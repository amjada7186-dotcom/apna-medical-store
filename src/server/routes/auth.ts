import { z } from "zod";
import { can, checkPassword, COOKIE, createSession, hashPassword, isStaff, PERMISSIONS, rateLimit, readToken, sendOtp, sha, verifyOtp, type Permission } from "../auth";
import { db } from "../db";
import { fail, parse, phone, required, text } from "../http";
import { bootstrapAdmin } from "../services/bootstrap";
import { route } from "../router";

export const publicUser = (u: { id: number; name: string; phone: string | null; email: string | null; role: string }) => ({
  id: u.id, name: u.name, phone: u.phone, email: u.email, role: u.role,
  permissions: (Object.keys(PERMISSIONS) as Permission[]).filter((p) => can(u.role, p)),
});

function session(req: Request, token: string, days: number, body: object) {
  const secure = new URL(req.url).protocol === "https:" || req.headers.get("x-forwarded-proto") === "https" ? "; Secure" : "";
  return Response.json({ ...body, token }, { headers: { "set-cookie": `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${days * 86400}${secure}` } });
}

route("POST", "/auth/otp/send", "public", async (c) => sendOtp(parse(z.object({ phone }), await c.json()).phone));

route("POST", "/auth/otp/verify", "public", async (c) => {
  const v = parse(z.object({ phone, code: z.string().regex(/^\d{6}$/, "Enter the 6-digit OTP") }), await c.json());
  await verifyOtp(v.phone, v.code);
  const user = await db.user.upsert({ where: { phone: v.phone }, create: { phone: v.phone }, update: {} });
  // Staff accounts must use the password login.
  if (isStaff(user.role) || !user.active) fail(403, "This number cannot use customer login");
  return session(c.req, await createSession(user.id, 30), 30, { user: publicUser(user) });
});

route("POST", "/auth/admin/login", "public", async (c) => {
  const v = parse(z.object({ email: z.string().trim().toLowerCase().email(), password: required() }), await c.json());
  await rateLimit(`login:${v.email}`, 8, 900);
  await bootstrapAdmin();
  const user = await db.user.findUnique({ where: { email: v.email } });
  if (!user?.passwordHash || !user.active || !isStaff(user.role) || !checkPassword(v.password, user.passwordHash)) fail(401, "Wrong email or password");
  await db.rateLimit.deleteMany({ where: { key: `login:${v.email}` } });
  await db.activityLog.create({ data: { userId: user!.id, action: "LOGIN" } });
  return session(c.req, await createSession(user!.id, 1), 1, { user: publicUser(user!) });
});

route("POST", "/auth/logout", "public", async (c) => {
  const t = readToken(c.req);
  if (t) await db.session.deleteMany({ where: { id: sha(t.token) } });
  return Response.json({ ok: true }, { headers: { "set-cookie": `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0` } });
});

route("GET", "/auth/me", "public", (c) => ({ user: c.user ? publicUser(c.user) : null }));

route("PUT", "/me", "user", async (c) => {
  const v = parse(z.object({ name: required(80), email: z.union([z.literal(""), z.string().trim().toLowerCase().email()]).optional() }), await c.json());
  // Staff email is the login name, so only the owner changes it (Staff screen).
  const email = isStaff(c.user.role) || v.email === undefined ? undefined : v.email || null;
  return publicUser(await db.user.update({ where: { id: c.user.id }, data: { name: v.name, email } }));
});

route("PUT", "/me/password", "staff", async (c) => {
  const v = parse(z.object({ current: text(), next: z.string().min(10, "Use at least 10 characters").max(200) }), await c.json());
  if (!checkPassword(v.current, c.user.passwordHash!)) fail(400, "Current password is wrong");
  await db.user.update({ where: { id: c.user.id }, data: { passwordHash: hashPassword(v.next) } });
  const t = readToken(c.req)!;
  await db.session.deleteMany({ where: { userId: c.user.id, id: { not: sha(t.token) } } });
});
