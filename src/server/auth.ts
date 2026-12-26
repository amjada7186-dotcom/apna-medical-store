import { createHash, randomBytes, randomInt, scryptSync, timingSafeEqual } from "node:crypto";
import { db } from "./db";
import { fail } from "./http";

export const COOKIE = "ams_session";
export const sha = (s: string) => createHash("sha256").update(s).digest("hex");

export function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
}
export function checkPassword(password: string, stored: string) {
  const [salt, hash] = stored.split(":");
  return timingSafeEqual(Buffer.from(hash, "hex"), scryptSync(password, salt, 64));
}

/** Which staff roles may use each admin area. ADMIN may use everything. */
export const PERMISSIONS = {
  dashboard: ["MANAGER", "PHARMACIST", "STAFF"],
  catalog: ["MANAGER", "PHARMACIST"],
  inventory: ["MANAGER", "PHARMACIST", "STAFF"],
  purchases: ["MANAGER"],
  orders: ["MANAGER", "PHARMACIST", "STAFF"],
  prescriptions: ["PHARMACIST"],
  payments: ["MANAGER"],
  delivery: ["MANAGER", "STAFF"],
  customers: ["MANAGER"],
  discounts: ["MANAGER"],
  reports: ["MANAGER"],
  support: ["MANAGER", "STAFF"],
  owner: [] as string[], // staff, branches, settings, activity logs
} as const;
export type Permission = keyof typeof PERMISSIONS;

export const isStaff = (role: string) => role !== "CUSTOMER";
export const can = (role: string, p: Permission) => role === "ADMIN" || (PERMISSIONS[p] as readonly string[]).includes(role);

export async function createSession(userId: number, days: number) {
  const token = randomBytes(32).toString("hex");
  await db.session.create({ data: { id: sha(token), userId, expiresAt: new Date(Date.now() + days * 864e5) } });
  return token;
}

export function readToken(req: Request) {
  const bearer = req.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (bearer) return { token: bearer, viaCookie: false };
  const cookie = req.headers.get("cookie")?.match(new RegExp(`(?:^|; )${COOKIE}=([a-f0-9]+)`))?.[1];
  return cookie ? { token: cookie, viaCookie: true } : null;
}

export async function currentUser(req: Request) {
  const t = readToken(req);
  if (!t) return null;
  const s = await db.session.findUnique({ where: { id: sha(t.token) }, include: { user: true } });
  return s && s.expiresAt > new Date() && s.user.active ? s.user : null;
}

export async function rateLimit(key: string, max: number, windowSec: number) {
  const reset = new Date(Date.now() + windowSec * 1000);
  const rows = await db.$queryRaw<{ count: number }[]>`
    INSERT INTO "RateLimit" ("key","count","resetAt") VALUES (${key}, 1, ${reset})
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "RateLimit"."resetAt" < (now() at time zone 'utc') THEN 1 ELSE "RateLimit"."count" + 1 END,
      "resetAt" = CASE WHEN "RateLimit"."resetAt" < (now() at time zone 'utc') THEN ${reset} ELSE "RateLimit"."resetAt" END
    RETURNING "count"`;
  if (rows[0].count > max) fail(429, "Too many attempts. Please try again later.");
}

const devOtp = () => process.env.OTP_DEV_MODE === "true" && process.env.APP_ENV !== "production";

export async function sendOtp(phone: string) {
  const url = process.env.SMS_WEBHOOK_URL;
  if (!devOtp() && !url) fail(503, "OTP login is not configured yet. Please contact the store.");
  await rateLimit(`otp:${phone}`, 5, 900);
  const code = String(randomInt(100000, 1000000));
  const data = { codeHash: sha(`${phone}:${code}`), attempts: 0, expiresAt: new Date(Date.now() + 5 * 60_000) };
  await db.otp.upsert({ where: { phone }, create: { phone, ...data }, update: data });
  if (devOtp()) return { devCode: code };
  const res = await fetch(url!, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${process.env.SMS_WEBHOOK_TOKEN ?? ""}` },
    body: JSON.stringify({ phone: `+91${phone}`, message: `Your Apna Medical Store OTP is ${code}. Valid for 5 minutes.` }),
  });
  if (!res.ok) fail(502, "Could not send the OTP. Please try again.");
  return {};
}

export async function verifyOtp(phone: string, code: string) {
  // Count the attempt first, atomically, so parallel guesses cannot exceed the limit.
  const n = await db.otp.updateMany({ where: { phone, attempts: { lt: 5 }, expiresAt: { gt: new Date() } }, data: { attempts: { increment: 1 } } });
  if (!n.count) fail(400, "OTP expired. Request a new one.");
  const used = await db.otp.deleteMany({ where: { phone, codeHash: sha(`${phone}:${code}`) } });
  if (!used.count) fail(400, "Incorrect OTP");
}
