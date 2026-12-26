import { db, type Tx } from "../db";
import { fail } from "../http";

/** Today's date in India, as a UTC midnight Date comparable with DATE columns. */
export const today = () => new Date(new Date(Date.now() + 5.5 * 36e5).toISOString().slice(0, 10));

export async function defaultBranch(tx: Tx = db) {
  const b = await tx.branch.findFirst({ where: { active: true }, orderBy: [{ isDefault: "desc" }, { id: "asc" }] });
  return b ?? fail(500, "No branch is configured. Run the database seed.");
}

/** Sellable (unexpired) stock per product in one branch. */
export async function stockFor(productIds: number[], branchId?: number, tx: Tx = db) {
  const branch = branchId ?? (await defaultBranch(tx)).id;
  const rows = await tx.batch.groupBy({
    by: ["productId"], _sum: { quantity: true },
    where: { productId: { in: productIds }, branchId: branch, expiry: { gt: today() } },
  });
  return new Map(rows.map((r) => [r.productId, r._sum.quantity ?? 0]));
}

export async function moveStock(tx: Tx, batchId: number, change: number, reason: string, ref: string, userId?: number) {
  const done = await tx.batch.updateMany({
    where: { id: batchId, ...(change < 0 ? { quantity: { gte: -change } } : {}) },
    data: { quantity: { increment: change } },
  });
  if (!done.count) fail(409, "Not enough stock in this batch");
  const b = await tx.batch.findUniqueOrThrow({ where: { id: batchId } });
  await tx.stockMovement.create({ data: { batchId, productId: b.productId, change, reason, ref, userId } });
  return b;
}

/** Adds received stock to a batch, creating it if needed. */
export async function receiveStock(tx: Tx, v: { productId: number; branchId: number; batchNo: string; expiry: Date; quantity: number; costPrice: number }, reason: string, ref: string, userId?: number) {
  const key = { productId: v.productId, branchId: v.branchId, batchNo: v.batchNo };
  const found = await tx.batch.findUnique({ where: { productId_branchId_batchNo: key } });
  if (found && found.expiry.getTime() !== v.expiry.getTime()) fail(409, `Batch ${v.batchNo} already exists with a different expiry date`);
  const batch = found ?? (await tx.batch.create({ data: { ...key, expiry: v.expiry, quantity: 0, costPrice: v.costPrice } }));
  return moveStock(tx, batch.id, v.quantity, reason, ref, userId);
}
