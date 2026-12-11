// Must come first: lets Express 4 catch errors thrown inside async handlers
// (without it, a failed database call would leave the request hanging).
import "express-async-errors";
import express, { NextFunction, Request, Response } from "express";
import cors from "cors";
import bcrypt from "bcryptjs";
import { prisma } from "./db";
import { requireAuth, requireRole, signToken } from "./auth";
import { bookingRouter } from "./booking";

const app = express();
app.use(cors({ origin: process.env.CLIENT_ORIGIN }));
app.use(express.json());

// Roles a person may pick for themselves at sign-up. ADMIN is deliberately absent:
// if clients could request it, anyone could make themselves an admin.
const SELF_SERVE_ROLES = ["CUSTOMER", "OWNER"];

app.post("/api/auth/register", async (req, res) => {
  const { email, name, password, role = "CUSTOMER" } = req.body ?? {};
  if (typeof email !== "string" || !/^\S+@\S+\.\S+$/.test(email)) return res.status(400).json({ error: "Enter a valid email." });
  if (typeof name !== "string" || !name.trim()) return res.status(400).json({ error: "Enter your name." });
  if (typeof password !== "string" || password.length < 8) return res.status(400).json({ error: "Password must be at least 8 characters." });
  if (!SELF_SERVE_ROLES.includes(role)) return res.status(400).json({ error: "Invalid role." });

  // Lowercase so "Sam@x.com" and "sam@x.com" can't become two accounts.
  const normalised = email.trim().toLowerCase();
  if (await prisma.user.findUnique({ where: { email: normalised } })) {
    return res.status(409).json({ error: "An account with that email already exists." });
  }

  // 12 rounds is a sensible cost: slow enough to hinder brute force, fast enough for logins.
  const passwordHash = await bcrypt.hash(password, 12);
  const user = await prisma.user.create({ data: { email: normalised, name: name.trim(), passwordHash, role } });
  res.status(201).json({ token: signToken(user), user: { id: user.id, email: user.email, name: user.name, role: user.role } });
});

app.post("/api/auth/login", async (req, res) => {
  const { email, password } = req.body ?? {};
  const user = typeof email === "string" ? await prisma.user.findUnique({ where: { email: email.trim().toLowerCase() } }) : null;
  const ok = user && typeof password === "string" && (await bcrypt.compare(password, user.passwordHash));
  // Same message for "no such email" and "wrong password" so attackers can't discover which emails exist.
  if (!user || !ok) return res.status(401).json({ error: "Incorrect email or password." });
  res.json({ token: signToken(user), user: { id: user.id, email: user.email, name: user.name, role: user.role } });
});

app.get("/api/me", requireAuth, async (_req, res) => {
  const user = await prisma.user.findUnique({
    where: { id: res.locals.userId },
    select: { id: true, email: true, name: true, role: true, createdAt: true }, // never select passwordHash
  });
  if (!user) return res.status(404).json({ error: "Account not found." });
  res.json({ user });
});

// Example of a role-protected route: only admins can list every user.
app.get("/api/admin/users", requireAuth, requireRole("ADMIN"), async (_req, res) => {
  const users = await prisma.user.findMany({ select: { id: true, email: true, name: true, role: true, createdAt: true } });
  res.json({ users });
});

app.use("/api", bookingRouter);

// Last-resort handler: log the real error for you, but show clients a generic message
// so internal details (table names, stack traces) never leak.
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error(err);
  res.status(500).json({ error: "Something went wrong on our side. Please try again." });
});

const port = Number(process.env.PORT) || 4000;
app.listen(port, () => console.log("API running on http://localhost:" + port));
