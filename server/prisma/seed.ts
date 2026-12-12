import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

// Fills a development database with a few sample businesses so Bookr has something to browse.
// Safe to run more than once: anything that already exists is skipped.
const prisma = new PrismaClient();

// "09:30" -> 570 minutes after midnight, the format the database stores.
const t = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));

const OWNER_EMAIL = "demo-owner@bookr.test";

const businesses = [
  {
    name: "Glow Beauty Studio",
    description: "Nails, blow-dries and facials",
    opensAt: t("09:00"), closesAt: t("18:00"), openDays: "1,2,3,4,5,6",
    services: [
      { name: "Manicure", durationMin: 45, priceCents: 22000 },
      { name: "Blow dry", durationMin: 45, priceCents: 18000 },
      { name: "Facial", durationMin: 60, priceCents: 35000 },
    ],
  },
  {
    name: "Mindful Motion Physio",
    description: "Sports injuries and rehabilitation",
    opensAt: t("08:00"), closesAt: t("16:00"), openDays: "1,2,3,4,5",
    services: [
      { name: "Initial assessment", durationMin: 60, priceCents: 65000 },
      { name: "Follow-up session", durationMin: 30, priceCents: 42000 },
    ],
  },
  {
    name: "BrightMinds Tutoring",
    description: "Afternoon maths and English lessons",
    opensAt: t("14:00"), closesAt: t("19:00"), openDays: "1,2,3,4",
    services: [
      { name: "Maths lesson", durationMin: 60, priceCents: 25000 },
      { name: "English lesson", durationMin: 60, priceCents: 25000 },
    ],
  },
];

async function main() {
  // Demo data has a known password, so never let it run against a real database.
  if (process.env.NODE_ENV === "production") throw new Error("Refusing to seed in production.");

  const owner = await prisma.user.upsert({
    where: { email: OWNER_EMAIL },
    update: {},
    create: { email: OWNER_EMAIL, name: "Demo Owner", passwordHash: await bcrypt.hash("demo12345", 12), role: "OWNER" },
  });

  for (const { services, ...business } of businesses) {
    const exists = await prisma.business.findFirst({ where: { name: business.name, ownerId: owner.id } });
    if (exists) continue;
    await prisma.business.create({ data: { ...business, ownerId: owner.id, services: { create: services } } });
    console.log("Created " + business.name);
  }
  console.log("Seed finished. Demo owner login: " + OWNER_EMAIL + " / demo12345");
}

main().finally(() => prisma.$disconnect());
