const API = import.meta.env.VITE_API_URL ?? "http://localhost:4000";

export type Role = "CUSTOMER" | "OWNER" | "ADMIN";
export type User = { id: number; email: string; name: string; role: Role };
export type Service = { id: number; name: string; durationMin: number; priceCents: number; businessId: number };
export type Business = {
  id: number; name: string; description: string;
  opensAt: number; closesAt: number; openDays: string; services: Service[];
};
export type Booking = {
  id: number; startsAt: string; endsAt: string; status: string; service: Service;
  business?: { id: number; name: string };
  customer?: { name: string; email: string };
};

// localStorage keeps the demo simple. In production, an httpOnly cookie is safer
// because JavaScript injected into the page (XSS) can read localStorage.
const TOKEN_KEY = "token";
export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (token: string | null) =>
  token ? localStorage.setItem(TOKEN_KEY, token) : localStorage.removeItem(TOKEN_KEY);

export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

// One place that attaches the token, parses JSON and turns failures into readable errors,
// so no page has to repeat that logic.
export async function api<T>(path: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
  const token = getToken();
  let res: Response;
  try {
    res = await fetch(API + path, {
      method: options.method ?? "GET",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) },
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    // fetch only rejects on network failure, not on HTTP errors like 404 or 409.
    throw new ApiError("Couldn't reach the server. Is the API running?", 0);
  }
  const data = await res.json().catch(() => ({}));
  // An expired or invalid token: clear it so the next page load starts logged out.
  if (res.status === 401 && token) setToken(null);
  if (!res.ok) throw new ApiError(data.error ?? "Something went wrong.", res.status);
  return data as T;
}

// ---- Formatting helpers ----
// Businesses run on South African time, so times are always shown in that zone
// even if the visitor's browser is set to another one.
const TZ = "Africa/Johannesburg";
export const formatTime = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-ZA", { hour: "2-digit", minute: "2-digit", timeZone: TZ });
export const formatDateTime = (iso: string) =>
  new Date(iso).toLocaleString("en-ZA", { dateStyle: "medium", timeStyle: "short", timeZone: TZ });
export const formatPrice = (cents: number) => "R" + (cents / 100).toFixed(2);
export const minutesToTime = (m: number) =>
  String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
export const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const describeDays = (openDays: string) => openDays.split(",").map((d) => DAY_NAMES[Number(d)]).join(", ");
// "en-CA" formats dates as YYYY-MM-DD, which is exactly what the availability endpoint expects.
export const today = () => new Date().toLocaleDateString("en-CA");
