import { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";

// Refuse to start without a secret: a missing one would let anyone forge tokens.
const secret = process.env.JWT_SECRET;
if (!secret) throw new Error("JWT_SECRET is not set. Copy .env.example to .env and fill it in.");
export const JWT_SECRET: string = secret;

export function signToken(user: { id: number; role: string }) {
  // Short expiry limits the damage if a token leaks. Refresh tokens are a good later upgrade.
  return jwt.sign({ sub: user.id, role: user.role }, JWT_SECRET, { expiresIn: "1h" });
}

// Verifies the Bearer token and puts the user's id and role on res.locals for later handlers.
export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: "Please log in." });
  try {
    const payload = jwt.verify(token, JWT_SECRET) as unknown as { sub: number; role: string };
    res.locals.userId = payload.sub;
    res.locals.role = payload.role;
    next();
  } catch {
    res.status(401).json({ error: "Your session has expired. Please log in again." });
  }
}

// Role gate. The role comes from the signed token, so the client can't change it.
export const requireRole = (...roles: string[]) => (_req: Request, res: Response, next: NextFunction) =>
  roles.includes(res.locals.role) ? next() : res.status(403).json({ error: "You don't have access to this." });
