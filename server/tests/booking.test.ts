import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import app from "../src/app";
import { prisma } from "../src/db";

const auth = (token: string) => ({ Authorization: "Bearer " + token });

// Unique emails so tests never collide with each other.
let counter = 0;
async function signUp(role: "CUSTOMER" | "OWNER") {
  const email = `${role.toLowerCase()}-${Date.now()}-${counter++}@test.local`;
  const res = await request(app)
    .post("/api/auth/register")
    .send({ name: "Test " + role, email, password: "password123", role });
  expect(res.status).toBe(201);
  return { token: res.body.token as string, email };
}

// A Monday about a week ahead, so the date is always in the future and the business is open.
// Businesses run on South African time (UTC+2), so 10:00 there is 08:00 UTC.
function slotAt(hour: number, minute = 0) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + 7);
  while (d.getUTCDay() !== 1) d.setUTCDate(d.getUTCDate() + 1);
  d.setUTCHours(hour - 2, minute, 0, 0);
  return d;
}
const book = (token: string, serviceId: number, startsAt: Date) =>
  request(app).post("/api/bookings").set(auth(token)).send({ serviceId, startsAt: startsAt.toISOString() });

let ownerToken: string, otherOwnerToken: string, customerToken: string, customer2Token: string;
let businessId: number, shortServiceId: number, longServiceId: number;

beforeAll(async () => {
  // Start from an empty database. Delete children before parents because of foreign keys.
  await prisma.booking.deleteMany();
  await prisma.service.deleteMany();
  await prisma.business.deleteMany();
  await prisma.user.deleteMany();

  ownerToken = (await signUp("OWNER")).token;
  otherOwnerToken = (await signUp("OWNER")).token;
  customerToken = (await signUp("CUSTOMER")).token;
  customer2Token = (await signUp("CUSTOMER")).token;

  const b = await request(app).post("/api/businesses").set(auth(ownerToken))
    .send({ name: "Test Barber", opensAt: "09:00", closesAt: "17:00", openDays: [1, 2, 3, 4, 5] });
  businessId = b.body.business.id;

  const s1 = await request(app).post(`/api/businesses/${businessId}/services`).set(auth(ownerToken))
    .send({ name: "Haircut", durationMin: 30, priceCents: 15000 });
  shortServiceId = s1.body.service.id;
  const s2 = await request(app).post(`/api/businesses/${businessId}/services`).set(auth(ownerToken))
    .send({ name: "Haircut and beard", durationMin: 60, priceCents: 25000 });
  longServiceId = s2.body.service.id;
});

afterAll(() => prisma.$disconnect());

describe("registration and login", () => {
  it("does not let people register themselves as ADMIN", async () => {
    const res = await request(app).post("/api/auth/register")
      .send({ name: "Sneaky", email: "sneaky@test.local", password: "password123", role: "ADMIN" });
    expect(res.status).toBe(400);
  });

  it("rejects a duplicate email", async () => {
    const { email } = await signUp("CUSTOMER");
    const res = await request(app).post("/api/auth/register")
      .send({ name: "Again", email, password: "password123", role: "CUSTOMER" });
    expect(res.status).toBe(409);
  });

  it("gives the same error for a wrong password and an unknown email", async () => {
    const { email } = await signUp("CUSTOMER");
    const wrongPassword = await request(app).post("/api/auth/login").send({ email, password: "not-the-password" });
    const unknownEmail = await request(app).post("/api/auth/login").send({ email: "nobody@test.local", password: "password123" });
    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    // Identical messages mean attackers can't tell which emails have accounts.
    expect(wrongPassword.body.error).toBe(unknownEmail.body.error);
  });
});

describe("permissions", () => {
  it("requires a token", async () => {
    expect((await request(app).get("/api/me")).status).toBe(401);
  });

  it("rejects an invalid token", async () => {
    expect((await request(app).get("/api/me").set(auth("not.a.real.token"))).status).toBe(401);
  });

  it("stops customers creating businesses", async () => {
    const res = await request(app).post("/api/businesses").set(auth(customerToken))
      .send({ name: "Nope", opensAt: "09:00", closesAt: "17:00" });
    expect(res.status).toBe(403);
  });

  it("stops owners making bookings", async () => {
    expect((await book(ownerToken, shortServiceId, slotAt(10))).status).toBe(403);
  });

  it("stops another owner adding services to this business", async () => {
    const res = await request(app).post(`/api/businesses/${businessId}/services`).set(auth(otherOwnerToken))
      .send({ name: "Hijack", durationMin: 30, priceCents: 100 });
    expect(res.status).toBe(403);
  });

  it("stops customers and other owners reading a business's bookings", async () => {
    const url = `/api/businesses/${businessId}/bookings`;
    expect((await request(app).get(url).set(auth(customerToken))).status).toBe(403);
    expect((await request(app).get(url).set(auth(otherOwnerToken))).status).toBe(403);
    expect((await request(app).get(url).set(auth(ownerToken))).status).toBe(200);
  });

  it("stops non-admins listing users", async () => {
    expect((await request(app).get("/api/admin/users").set(auth(customerToken))).status).toBe(403);
  });

  it("stops strangers cancelling someone else's booking", async () => {
    const booked = await book(customerToken, shortServiceId, slotAt(15));
    expect(booked.status).toBe(201);
    const id = booked.body.booking.id;
    expect((await request(app).patch(`/api/bookings/${id}/cancel`).set(auth(customer2Token))).status).toBe(403);
    expect((await request(app).patch(`/api/bookings/${id}/cancel`).set(auth(otherOwnerToken))).status).toBe(403);
    // The business owner is allowed to cancel.
    expect((await request(app).patch(`/api/bookings/${id}/cancel`).set(auth(ownerToken))).status).toBe(200);
  });
});

describe("booking rules", () => {
  it("books a free slot and removes it from availability", async () => {
    const start = slotAt(10);
    expect((await book(customerToken, shortServiceId, start)).status).toBe(201);

    const date = new Date(start.getTime() + 2 * 3600_000).toISOString().slice(0, 10);
    const res = await request(app).get(`/api/businesses/${businessId}/availability?serviceId=${shortServiceId}&date=${date}`);
    expect(res.body.slots).not.toContain(start.toISOString());
  });

  it("rejects a second booking for the same slot", async () => {
    const res = await book(customer2Token, shortServiceId, slotAt(10));
    expect(res.status).toBe(409);
  });

  it("rejects a booking that overlaps an existing one", async () => {
    // 09:30 + 60 minutes runs until 10:30, overlapping the 10:00 haircut.
    expect((await book(customer2Token, longServiceId, slotAt(9, 30))).status).toBe(409);
  });

  it("allows back-to-back bookings, since touching ends don't overlap", async () => {
    expect((await book(customer2Token, shortServiceId, slotAt(10, 30))).status).toBe(201);
  });

  it("rejects times outside opening hours", async () => {
    expect((await book(customerToken, shortServiceId, slotAt(7))).status).toBe(400);
    // 16:30 + 60 minutes would run past the 17:00 closing time.
    expect((await book(customerToken, longServiceId, slotAt(16, 30))).status).toBe(400);
  });

  it("rejects start times that aren't on the 30-minute grid", async () => {
    expect((await book(customerToken, shortServiceId, slotAt(12, 15))).status).toBe(400);
  });

  it("rejects times in the past", async () => {
    expect((await book(customerToken, shortServiceId, new Date(Date.now() - 3600_000))).status).toBe(400);
  });

  it("frees a slot when its booking is cancelled", async () => {
    const start = slotAt(13);
    const first = await book(customerToken, shortServiceId, start);
    expect(first.status).toBe(201);
    expect((await request(app).patch(`/api/bookings/${first.body.booking.id}/cancel`).set(auth(customerToken))).status).toBe(200);
    expect((await book(customer2Token, shortServiceId, start)).status).toBe(201);
  });
});

describe("managing businesses and services", () => {
  // A throwaway business with no bookings, so deleting it can succeed.
  let tmpBusinessId: number;
  let tmpServiceId: number;

  beforeAll(async () => {
    const b = await request(app).post("/api/businesses").set(auth(ownerToken))
      .send({ name: "Temp Salon", opensAt: "09:00", closesAt: "17:00", openDays: [1, 2, 3, 4, 5] });
    tmpBusinessId = b.body.business.id;
    const s = await request(app).post(`/api/businesses/${tmpBusinessId}/services`).set(auth(ownerToken))
      .send({ name: "Trim", durationMin: 30, priceCents: 10000 });
    tmpServiceId = s.body.service.id;
  });

  it("lets an owner edit their service", async () => {
    const res = await request(app).patch(`/api/services/${tmpServiceId}`).set(auth(ownerToken))
      .send({ name: "Trim and style", durationMin: 45, priceCents: 12000 });
    expect(res.status).toBe(200);
    expect(res.body.service).toMatchObject({ name: "Trim and style", durationMin: 45, priceCents: 12000 });
  });

  it("rejects an invalid service edit", async () => {
    const res = await request(app).patch(`/api/services/${tmpServiceId}`).set(auth(ownerToken))
      .send({ name: "Trim", durationMin: 1, priceCents: 12000 });
    expect(res.status).toBe(400);
  });

  it("stops other owners and customers editing or deleting", async () => {
    const edit = { name: "Hijack", durationMin: 30, priceCents: 100 };
    expect((await request(app).patch(`/api/services/${tmpServiceId}`).set(auth(otherOwnerToken)).send(edit)).status).toBe(403);
    expect((await request(app).patch(`/api/services/${tmpServiceId}`).set(auth(customerToken)).send(edit)).status).toBe(403);
    expect((await request(app).delete(`/api/services/${tmpServiceId}`).set(auth(otherOwnerToken))).status).toBe(403);
    const business = { name: "Hijack", opensAt: "09:00", closesAt: "17:00", openDays: [1] };
    expect((await request(app).patch(`/api/businesses/${tmpBusinessId}`).set(auth(otherOwnerToken)).send(business)).status).toBe(403);
    expect((await request(app).delete(`/api/businesses/${tmpBusinessId}`).set(auth(otherOwnerToken))).status).toBe(403);
  });

  it("lets an owner edit their business, and validates the hours", async () => {
    const ok = await request(app).patch(`/api/businesses/${tmpBusinessId}`).set(auth(ownerToken))
      .send({ name: "Temp Salon & Spa", description: "Renamed", opensAt: "08:00", closesAt: "16:00", openDays: [1, 2, 3] });
    expect(ok.status).toBe(200);
    expect(ok.body.business).toMatchObject({ name: "Temp Salon & Spa", opensAt: 480, closesAt: 960, openDays: "1,2,3" });

    const bad = await request(app).patch(`/api/businesses/${tmpBusinessId}`).set(auth(ownerToken))
      .send({ name: "Temp Salon", opensAt: "17:00", closesAt: "09:00", openDays: [1] });
    expect(bad.status).toBe(400);
  });

  it("refuses to delete a service or business that has bookings", async () => {
    // The main test business and service already have bookings from the tests above.
    expect((await request(app).delete(`/api/services/${shortServiceId}`).set(auth(ownerToken))).status).toBe(409);
    expect((await request(app).delete(`/api/businesses/${businessId}`).set(auth(ownerToken))).status).toBe(409);
  });

  it("deletes a service, then a business, when there are no bookings", async () => {
    expect((await request(app).delete(`/api/services/${tmpServiceId}`).set(auth(ownerToken))).status).toBe(200);
    const after = await request(app).get(`/api/businesses/${tmpBusinessId}`);
    expect(after.body.business.services).toHaveLength(0);

    expect((await request(app).delete(`/api/businesses/${tmpBusinessId}`).set(auth(ownerToken))).status).toBe(200);
    expect((await request(app).get(`/api/businesses/${tmpBusinessId}`)).status).toBe(404);
  });
});

describe("concurrency", () => {
  it("lets exactly one of many simultaneous requests win a slot", async () => {
    const start = slotAt(14);
    const tokens = [customerToken, customer2Token];
    // Eight requests fired at the same moment for the same slot.
    const results = await Promise.all(Array.from({ length: 8 }, (_, i) => book(tokens[i % 2], shortServiceId, start)));
    const statuses = results.map((r) => r.status);

    expect(statuses.filter((s) => s === 201)).toHaveLength(1);
    // Everyone else must get a clean "slot taken" (409) or an honest "busy, retry" (503).
    // A 500 would mean an unhandled database error leaked out.
    expect(statuses.filter((s) => s !== 201).every((s) => s === 409 || s === 503)).toBe(true);
    // The database itself must also hold exactly one confirmed booking for that slot.
    const stored = await prisma.booking.count({ where: { businessId, startsAt: start, status: "CONFIRMED" } });
    expect(stored).toBe(1);
  });
});
