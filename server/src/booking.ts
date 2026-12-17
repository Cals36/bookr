import { Router } from "express";
import { prisma } from "./db";
import { requireAuth, requireRole } from "./auth";

export const bookingRouter = Router();

const MIN = 60_000;
const DAY = 24 * 60 * MIN;
// Businesses run on South African time (UTC+2, no daylight saving). Dates are stored in UTC,
// so every "9 o'clock" is shifted by this offset. Make it per-business if you go international.
const TZ_OFFSET_MIN = Number(process.env.BUSINESS_TZ_OFFSET_MIN ?? 120);
// Bookings must start on a 30-minute grid so slots line up neatly.
const SLOT_STEP_MIN = 30;

// How many times to retry a booking that failed only because the database was busy.
const MAX_ATTEMPTS = 8;

// Errors meaning "another request was writing at the same moment", not "your request is wrong".
// With Serializable isolation the database aborts one of two competing transactions, and a burst of
// requests can also use up the available connections, so some attempts fail this way.
// P2034 = write conflict, P2028 = couldn't start a transaction in time, P1008 = timed out.
function isTransient(err: unknown) {
  const code = (err as { code?: string }).code ?? "";
  const message = String((err as Error)?.message ?? "");
  return ["P2034", "P2028", "P1008"].includes(code) || /locked|busy|write conflict|deadlock/i.test(message);
}

class SlotTakenError extends Error {}

// Turns "09:30" into minutes after midnight (570); returns null if the text isn't a valid time.
function parseTime(text: unknown): number | null {
  const m = typeof text === "string" ? /^(\d{2}):(\d{2})$/.exec(text) : null;
  if (!m || +m[1] > 23 || +m[2] > 59) return null;
  return +m[1] * 60 + +m[2];
}

type Hours = { opensAt: number; closesAt: number; openDays: string };

// The one rule that decides whether a start time is bookable, shared by the
// availability list and the booking endpoint so they can never disagree.
function fitsOpeningHours(start: Date, durationMin: number, b: Hours) {
  const local = start.getTime() + TZ_OFFSET_MIN * MIN;
  const minuteOfDay = Math.floor((local % DAY) / MIN);
  const weekday = new Date(local).getUTCDay();
  return (
    b.openDays.split(",").map(Number).includes(weekday) &&
    minuteOfDay >= b.opensAt &&
    minuteOfDay + durationMin <= b.closesAt &&
    minuteOfDay % SLOT_STEP_MIN === 0
  );
}

// Reject non-numeric ids like /businesses/abc before they reach the database.
bookingRouter.param("id", (_req, res, next, value) =>
  /^\d+$/.test(value) ? next() : res.status(400).json({ error: "Invalid id." }),
);

// Shared by create and edit, so both enforce exactly the same rules.
// The "ok" flag lets TypeScript tell a valid result from an error message.
function parseBusiness(body: Record<string, unknown> | undefined) {
  const { name, description = "", opensAt, closesAt, openDays = [1, 2, 3, 4, 5] } = body ?? {};
  const opens = parseTime(opensAt);
  const closes = parseTime(closesAt);
  if (typeof name !== "string" || !name.trim()) return { ok: false, error: "Enter a business name." } as const;
  if (opens === null || closes === null || closes <= opens) {
    return { ok: false, error: "Use HH:MM times, and closing time must be after opening time." } as const;
  }
  const days = Array.isArray(openDays) ? openDays : [];
  if (!days.length || !days.every((d) => Number.isInteger(d) && d >= 0 && d <= 6)) {
    return { ok: false, error: "openDays must be a list of weekday numbers, 0 (Sun) to 6 (Sat)." } as const;
  }
  return {
    ok: true,
    data: { name: name.trim(), description: String(description), opensAt: opens, closesAt: closes, openDays: days.join(",") },
  } as const;
}

function parseService(body: Record<string, unknown> | undefined) {
  const { name, durationMin, priceCents } = body ?? {};
  if (typeof name !== "string" || !name.trim()) return { ok: false, error: "Enter a service name." } as const;
  if (typeof durationMin !== "number" || !Number.isInteger(durationMin) || durationMin < 5 || durationMin > 480) {
    return { ok: false, error: "Duration must be 5 to 480 minutes." } as const;
  }
  if (typeof priceCents !== "number" || !Number.isInteger(priceCents) || priceCents < 0) {
    return { ok: false, error: "Price must be a whole number of cents." } as const;
  }
  return { ok: true, data: { name: name.trim(), durationMin, priceCents } } as const;
}

// Returns the business if the signed-in user owns it, otherwise the HTTP status and message to send.
// The "ok" flag lets TypeScript tell the two outcomes apart.
async function ownedBusiness(businessId: number, userId: number) {
  const business = await prisma.business.findUnique({ where: { id: businessId } });
  if (!business) return { ok: false, status: 404, message: "Business not found." } as const;
  if (business.ownerId !== userId) return { ok: false, status: 403, message: "That isn't your business." } as const;
  return { ok: true, business } as const;
}

// Same idea for a service: it belongs to a business, and the business belongs to an owner.
async function ownedService(serviceId: number, userId: number) {
  const service = await prisma.service.findUnique({ where: { id: serviceId }, include: { business: true } });
  if (!service) return { ok: false, status: 404, message: "Service not found." } as const;
  if (service.business.ownerId !== userId) return { ok: false, status: 403, message: "That isn't your service." } as const;
  return { ok: true, service } as const;
}

// ---------- Businesses and services ----------

bookingRouter.get("/businesses", async (_req, res) => {
  res.json({ businesses: await prisma.business.findMany({ include: { services: true }, orderBy: { name: "asc" } }) });
});

// The signed-in owner's own businesses. Declared before /businesses/:id so that
// "mine" is matched here instead of being treated as an id.
bookingRouter.get("/businesses/mine", requireAuth, requireRole("OWNER"), async (_req, res) => {
  const businesses = await prisma.business.findMany({
    where: { ownerId: res.locals.userId },
    include: { services: true },
    orderBy: { name: "asc" },
  });
  res.json({ businesses });
});

bookingRouter.get("/businesses/:id", async (req, res) => {
  const business = await prisma.business.findUnique({ where: { id: Number(req.params.id) }, include: { services: true } });
  if (!business) return res.status(404).json({ error: "Business not found." });
  res.json({ business });
});

bookingRouter.post("/businesses", requireAuth, requireRole("OWNER"), async (req, res) => {
  const parsed = parseBusiness(req.body);
  if (!parsed.ok) return res.status(400).json({ error: parsed.error });
  const business = await prisma.business.create({ data: { ...parsed.data, ownerId: res.locals.userId } });
  res.status(201).json({ business });
});

bookingRouter.patch("/businesses/:id", requireAuth, requireRole("OWNER"), async (req, res) => {
  const owned = await ownedBusiness(Number(req.params.id), res.locals.userId);
  if (!owned.ok) return res.status(owned.status).json({ error: owned.message });
  const parsed = parseBusiness(req.body);
  if (!parsed.ok) return res.status(400).json({ error: parsed.error });
  // Existing bookings keep their own start and end times, so changing the hours never rewrites history.
  const business = await prisma.business.update({ where: { id: owned.business.id }, data: parsed.data });
  res.json({ business });
});

bookingRouter.delete("/businesses/:id", requireAuth, requireRole("OWNER"), async (req, res) => {
  const owned = await ownedBusiness(Number(req.params.id), res.locals.userId);
  if (!owned.ok) return res.status(owned.status).json({ error: owned.message });
  // Cancelled bookings count too: they are the business's history, and the database links them to it.
  const bookings = await prisma.booking.count({ where: { businessId: owned.business.id } });
  if (bookings > 0) {
    return res.status(409).json({ error: "This business has bookings, so it can't be deleted. Its history is kept." });
  }
  await prisma.business.delete({ where: { id: owned.business.id } }); // its services are deleted with it
  res.json({ deleted: true });
});

bookingRouter.post("/businesses/:id/services", requireAuth, requireRole("OWNER"), async (req, res) => {
  const owned = await ownedBusiness(Number(req.params.id), res.locals.userId);
  if (!owned.ok) return res.status(owned.status).json({ error: owned.message });
  const parsed = parseService(req.body);
  if (!parsed.ok) return res.status(400).json({ error: parsed.error });
  const service = await prisma.service.create({ data: { ...parsed.data, businessId: owned.business.id } });
  res.status(201).json({ service });
});

bookingRouter.patch("/services/:id", requireAuth, requireRole("OWNER"), async (req, res) => {
  const owned = await ownedService(Number(req.params.id), res.locals.userId);
  if (!owned.ok) return res.status(owned.status).json({ error: owned.message });
  const parsed = parseService(req.body);
  if (!parsed.ok) return res.status(400).json({ error: parsed.error });
  const service = await prisma.service.update({ where: { id: owned.service.id }, data: parsed.data });
  res.json({ service });
});

bookingRouter.delete("/services/:id", requireAuth, requireRole("OWNER"), async (req, res) => {
  const owned = await ownedService(Number(req.params.id), res.locals.userId);
  if (!owned.ok) return res.status(owned.status).json({ error: owned.message });
  const bookings = await prisma.booking.count({ where: { serviceId: owned.service.id } });
  if (bookings > 0) {
    return res.status(409).json({ error: "This service has bookings, so it can't be deleted. Its history is kept." });
  }
  await prisma.service.delete({ where: { id: owned.service.id } });
  res.json({ deleted: true });
});

// ---------- Availability ----------

// Lists every free start time for one service on one local date, e.g. ?serviceId=1&date=2026-12-14
bookingRouter.get("/businesses/:id/availability", async (req, res) => {
  const businessId = Number(req.params.id);
  const serviceId = Number(req.query.serviceId);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(req.query.date ?? ""));
  if (!m || !Number.isInteger(serviceId)) return res.status(400).json({ error: "Provide serviceId and date as YYYY-MM-DD." });

  const service = await prisma.service.findFirst({ where: { id: serviceId, businessId }, include: { business: true } });
  if (!service) return res.status(404).json({ error: "Service not found for this business." });
  const { business } = service;

  // Local midnight expressed in UTC, then walk forward through the opening hours.
  const dayStart = Date.UTC(+m[1], +m[2] - 1, +m[3]) - TZ_OFFSET_MIN * MIN;
  const open = dayStart + business.opensAt * MIN;
  const close = dayStart + business.closesAt * MIN;

  // One query for the whole day, then compare in memory, instead of one query per slot.
  const taken = await prisma.booking.findMany({
    where: { businessId, status: "CONFIRMED", startsAt: { lt: new Date(close) }, endsAt: { gt: new Date(open) } },
  });

  const slots: string[] = [];
  const duration = service.durationMin * MIN;
  for (let start = open; start + duration <= close; start += SLOT_STEP_MIN * MIN) {
    const end = start + duration;
    // Two time ranges overlap when each starts before the other ends.
    const clash = taken.some((b) => b.startsAt.getTime() < end && b.endsAt.getTime() > start);
    if (!clash && start > Date.now() && fitsOpeningHours(new Date(start), service.durationMin, business)) {
      slots.push(new Date(start).toISOString());
    }
  }
  res.json({ slots });
});

// ---------- Bookings ----------

bookingRouter.post("/bookings", requireAuth, requireRole("CUSTOMER"), async (req, res) => {
  const serviceId = Number(req.body?.serviceId);
  const start = new Date(req.body?.startsAt);
  if (!Number.isInteger(serviceId) || isNaN(start.getTime())) return res.status(400).json({ error: "Provide serviceId and startsAt (ISO date-time)." });
  if (start.getTime() <= Date.now()) return res.status(400).json({ error: "Pick a time in the future." });

  const service = await prisma.service.findUnique({ where: { id: serviceId }, include: { business: true } });
  if (!service) return res.status(404).json({ error: "Service not found." });
  if (!fitsOpeningHours(start, service.durationMin, service.business)) {
    return res.status(400).json({ error: "That time is outside opening hours." });
  }
  const end = new Date(start.getTime() + service.durationMin * MIN);

  // Busy-database failures say nothing about the slot, so retry a few times. On the retry the
  // overlap check sees the winner's booking and answers with a clean 409.
  for (let attempt = 1; ; attempt++) {
    try {
      // The check and the insert must happen as one unit. Without a transaction, two customers
      // could both pass the check at the same moment and both get the slot (a race condition).
      // Serializable makes the database treat the two attempts as if they ran one after the other.
      const booking = await prisma.$transaction(
        async (tx) => {
          const clash = await tx.booking.findFirst({
            where: { businessId: service.businessId, status: "CONFIRMED", startsAt: { lt: end }, endsAt: { gt: start } },
          });
          if (clash) throw new SlotTakenError();
          return tx.booking.create({
            data: { startsAt: start, endsAt: end, customerId: res.locals.userId, serviceId: service.id, businessId: service.businessId },
          });
        },
        { isolationLevel: "Serializable" },
      );
      return res.status(201).json({ booking });
    } catch (err) {
      // Normally our own overlap check catches a taken slot. The database's exclusion constraint
      // (see the migration) is the backstop that refuses an overlap even if two requests slip past it.
      const message = String((err as Error)?.message ?? "");
      if (err instanceof SlotTakenError || /exclusion constraint/i.test(message)) {
        return res.status(409).json({ error: "That time was just booked. Pick another slot." });
      }
      if (!isTransient(err)) throw err;
      if (attempt >= MAX_ATTEMPTS) return res.status(503).json({ error: "Bookr is busy right now. Please try again." });
      // Pause a short random time so competing requests don't collide again at the same instant.
      await new Promise((resolve) => setTimeout(resolve, 25 + Math.random() * 50 * attempt));
    }
  }
});

bookingRouter.get("/bookings/mine", requireAuth, async (_req, res) => {
  const bookings = await prisma.booking.findMany({
    where: { customerId: res.locals.userId },
    include: { service: true, business: { select: { id: true, name: true } } },
    orderBy: { startsAt: "asc" },
  });
  res.json({ bookings });
});

bookingRouter.get("/businesses/:id/bookings", requireAuth, requireRole("OWNER"), async (req, res) => {
  const owned = await ownedBusiness(Number(req.params.id), res.locals.userId);
  if (!owned.ok) return res.status(owned.status).json({ error: owned.message });
  const bookings = await prisma.booking.findMany({
    where: { businessId: owned.business.id },
    include: { service: true, customer: { select: { name: true, email: true } } },
    orderBy: { startsAt: "asc" },
  });
  res.json({ bookings });
});

// Either side can cancel: the customer who booked, or the owner of the business.
bookingRouter.patch("/bookings/:id/cancel", requireAuth, async (req, res) => {
  const booking = await prisma.booking.findUnique({ where: { id: Number(req.params.id) }, include: { business: true } });
  if (!booking) return res.status(404).json({ error: "Booking not found." });
  const userId = res.locals.userId;
  if (booking.customerId !== userId && booking.business.ownerId !== userId) {
    return res.status(403).json({ error: "You can't cancel this booking." });
  }
  const updated = await prisma.booking.update({ where: { id: booking.id }, data: { status: "CANCELLED" } });
  res.json({ booking: updated });
});
