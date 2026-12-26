import { hashPassword } from "../src/server/auth";
import { db } from "../src/server/db";

async function main() {
  if (!(await db.branch.count())) await db.branch.create({ data: { name: "Main Store", isDefault: true } });
  const email = process.env.ADMIN_EMAIL?.toLowerCase(), password = process.env.ADMIN_PASSWORD;
  if (email && password) {
    if (password.length < 10) throw new Error("ADMIN_PASSWORD must be at least 10 characters");
    await db.user.upsert({ where: { email }, update: {}, create: { email, name: "Owner", role: "ADMIN", passwordHash: hashPassword(password) } });
  }
  if (process.env.SEED_DEMO === "true") {
    const category = await db.category.upsert({ where: { name: "Demo Category" }, update: {}, create: { name: "Demo Category" } });
    const branch = await db.branch.findFirstOrThrow({ where: { isDefault: true } });
    for (const n of [1, 2, 3, 4]) {
      await db.product.upsert({
        where: { sku: `DEMO-${n}` }, update: {},
        create: {
          sku: `DEMO-${n}`, name: `[DEMO] Sample Product ${n}`, categoryId: category.id, mrp: 10000 * n, price: 9000 * n, requiresRx: n === 4,
          description: "Demo data for testing. Delete before launch.",
          batches: { create: { branchId: branch.id, batchNo: "DEMO", expiry: new Date("2030-12-31"), quantity: 50 } },
        },
      });
    }
  }
  console.log("Seed complete");
}
main().finally(() => db.$disconnect());
