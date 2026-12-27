import { hashPassword } from "../auth";
import { db } from "../db";

/** Creates the main branch and the first admin from ADMIN_EMAIL / ADMIN_PASSWORD. Does nothing once an admin exists. */
export async function bootstrapAdmin() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase(), password = process.env.ADMIN_PASSWORD;
  if (!email || !password || password.length < 10) return;
  await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(2, 0)`;
    if (await tx.user.count({ where: { role: "ADMIN" } })) return;
    if (!(await tx.branch.count())) await tx.branch.create({ data: { name: "Main Store", isDefault: true } });
    await tx.user.create({ data: { email, name: "Owner", role: "ADMIN", passwordHash: hashPassword(password) } });
  });
}
