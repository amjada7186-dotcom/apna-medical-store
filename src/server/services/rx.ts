import { createHash } from "node:crypto";
import { db, type Tx } from "../db";
import { fail } from "../http";
import { defaultBranch, moveStock, stockFor, today } from "./inventory";
import { checkLocal, type Point } from "./local-delivery";
import { notify } from "./orders";
import { getSettings } from "./settings";
import { saveFile, sniff } from "./files";

/** Only these drug schedules may be quoted for home delivery. H1, X and narcotic medicines are refused. */
export const SCHEDULES = ["NONE", "H", "H1", "X", "NARCOTIC"] as const;
const DELIVERABLE = new Set(["NONE", "H"]);
/** Days a prescription stays usable for home delivery (G.S.R. 220(E)). */
export const MAX_AGE = { ACUTE: 7, CHRONIC: 30 };

export const OPEN = ["SUBMITTED", "UNDER_REVIEW", "CLARIFICATION", "CHANGES_REQUESTED", "QUOTED"];
export const READY_MESSAGE = "आपके डॉक्टर के पर्चे की जाँच फार्मासिस्ट द्वारा पूरी हो गई है। कृपया दवाइयों और बिल की जानकारी देखकर अपना ऑर्डर कन्फर्म करें।";

export type QuoteLine = {
  productId: number; name: string; brand: string; composition: string; packSize: string; strength: string; form: string;
  schedule: (typeof SCHEDULES)[number]; quantity: number; mrp: number; price: number; gstRate: number; hsn: string;
};
export type Quote = {
  lines: QuoteLine[];
  prescription: { doctorName: string; doctorRegNo: string; date: string; course: keyof typeof MAX_AGE };
  reviewer: { userId: number; name: string; regNo: string; council: string; at: string };
  note: string;
};

export const requestCode = (id: number) => `RX-${String(id).padStart(6, "0")}`;

export function checkPrescriptionAge(p: Quote["prescription"]) {
  const age = Math.round((today().getTime() - new Date(p.date).getTime()) / 864e5);
  if (!(age >= 0)) fail(400, "Prescription date cannot be in the future");
  if (age > MAX_AGE[p.course]) fail(409, `This prescription is ${age} days old. The limit is ${MAX_AGE[p.course]} days.`);
}

/** The bill for a quotation. Prices already include GST, as everywhere else in the shop. */
export async function bill(lines: QuoteLine[]) {
  const s = await getSettings();
  const rows = lines.map((l) => {
    const total = l.price * l.quantity;
    return { ...l, total, gst: Math.round(total - total / (1 + l.gstRate / 100)), discount: (l.mrp - l.price) * l.quantity };
  });
  const sum = (f: (r: (typeof rows)[number]) => number) => rows.reduce((a, r) => a + f(r), 0);
  const subtotal = sum((r) => r.total);
  const deliveryFee = !rows.length || subtotal >= s.freeDeliveryAbove ? 0 : s.deliveryFee;
  return { lines: rows, mrpTotal: sum((r) => r.mrp * r.quantity), discount: sum((r) => r.discount), gst: sum((r) => r.gst), subtotal, deliveryFee, total: subtotal + deliveryFee };
}

type Upload = { name: string; data: Uint8Array };

/** Stores prescription pages privately, readable only by their owner and authorised pharmacy staff. */
export async function addFiles(tx: Tx, requestId: number, userId: number, files: Upload[]) {
  if ((await tx.rxRequestFile.count({ where: { requestId } })) + files.length > 10) fail(400, "A request can hold at most 10 files");
  for (const f of files) {
    if (!["image/jpeg", "image/png", "application/pdf"].includes(sniff(f.data) ?? "")) fail(400, `${f.name}: only JPG, PNG or PDF files are allowed`);
    const file = await saveFile(f.name, f.data, { pdf: true, isPrivate: true, ownerId: userId }, tx);
    await tx.rxRequestFile.create({ data: { requestId, fileId: file.id, sha256: createHash("sha256").update(f.data).digest("hex") } });
  }
}

type Confirm = { paymentMethod: "COD" | "UPI"; delivery?: "PIN" | "LOCAL"; location?: Point; expectedTotal: number };

/**
 * Turns an approved quotation into an order, only when the customer confirms.
 * COD is confirmed (and invoiced) at once. UPI stays pending until staff verify the payment, as for every order.
 */
export async function confirmQuote(userId: number, requestId: number, input: Confirm) {
  const s = await getSettings();
  if (input.paymentMethod === "COD" && !s.codEnabled) fail(400, "Cash on delivery is not available");
  if (input.paymentMethod === "UPI" && !(s.upiEnabled && s.upiId)) fail(400, "UPI payment is not available");

  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(1, ${userId}::int)`;
    await tx.$queryRaw`SELECT id FROM "RxRequest" WHERE id = ${requestId} FOR UPDATE`;
    const r = await tx.rxRequest.findFirst({ where: { id: requestId, userId } });
    if (!r) return fail(404, "Request not found");
    if (r.orderId) return { orderId: r.orderId }; // a second tap returns the same order
    if (r.status !== "QUOTED") return fail(409, "There is no quotation waiting for your confirmation");
    const q = r.quote as unknown as Quote;
    checkPrescriptionAge(q.prescription);
    const totals = await bill(q.lines);
    if (totals.total !== input.expectedTotal) fail(409, "The amount has changed. Please check the bill again.");

    const address = r.address as Record<string, string>;
    let localDelivery: { method: "LOCAL_FAST"; distanceKm: number; minMinutes: number; maxMinutes: number } | undefined;
    if (input.delivery === "LOCAL") {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(3, 0)`;
      const check = await checkLocal(address.pincode, input.location, s.deliveryPincodes, tx);
      if (!check.available) return fail(409, check.reason);
      localDelivery = { method: "LOCAL_FAST", distanceKm: check.distanceKm, minMinutes: check.minMinutes, maxMinutes: check.maxMinutes };
    } else {
      const pins = s.deliveryPincodes.split(/[\s,]+/).filter(Boolean);
      if (pins.length && !pins.includes(address.pincode)) fail(400, "We do not deliver to this pincode yet");
    }

    const branch = await defaultBranch(tx);
    const items = [];
    for (const l of [...q.lines].sort((a, b) => a.productId - b.productId)) { // same lock order as checkout
      const p = await tx.product.findUnique({ where: { id: l.productId } });
      if (!p || !p.active || !p.onlineSale) fail(409, `${l.name} is no longer available. Please ask the pharmacist for a new quotation.`);
      if (l.price > p!.mrp) fail(409, `The price of ${l.name} has changed. Please ask the pharmacist for a new quotation.`);
      await tx.$queryRaw`SELECT id FROM "Batch" WHERE "productId" = ${l.productId} AND "branchId" = ${branch.id} ORDER BY id FOR UPDATE`;
      const batches = await tx.batch.findMany({
        where: { productId: l.productId, branchId: branch.id, quantity: { gt: 0 }, expiry: { gt: today() } },
        orderBy: [{ expiry: "asc" }, { id: "asc" }],
      });
      let left = l.quantity;
      const allocations: { batchId: number; batchNo: string; expiry: string; qty: number }[] = [];
      for (const b of batches) {
        if (!left) break;
        const qty = Math.min(left, b.quantity);
        allocations.push({ batchId: b.id, batchNo: b.batchNo, expiry: b.expiry.toISOString().slice(0, 10), qty });
        left -= qty;
      }
      if (left) fail(409, `Only ${l.quantity - left} of ${l.name} in stock. Please use Request Changes.`);
      items.push({ productId: l.productId, name: l.name, quantity: l.quantity, price: l.price, mrp: l.mrp, gstRate: l.gstRate, hsn: l.hsn, allocations });
    }

    const cod = input.paymentMethod === "COD";
    const order = await tx.order.create({
      data: {
        userId, idempotencyKey: `rx-${r.id}`, paymentMethod: input.paymentMethod, status: cod ? "CONFIRMED" : "PENDING",
        subtotal: totals.subtotal, discount: 0, deliveryFee: totals.deliveryFee, total: totals.total,
        address: localDelivery ? { ...address, localDelivery } : address,
        items: { create: items },
        events: { create: [{ status: "PENDING", note: `Confirmed by customer from ${requestCode(r.id)}` }, ...(cod ? [{ status: "CONFIRMED", note: "" }] : [])] },
      },
    });
    for (const l of items) for (const a of l.allocations) await moveStock(tx, a.batchId, -a.qty, "SALE", `order:${order.id}`, userId);
    await tx.rxRequest.update({ where: { id: r.id }, data: { status: "ORDERED", orderId: order.id } });
    if (cod) {
      await tx.invoice.create({ data: { orderId: order.id } });
      await notify(tx, userId, `Order #${order.id} confirmed`, `Your prescription order ${requestCode(r.id)} is confirmed.`);
      await notify(tx, userId, `Invoice ready for order #${order.id}`, "Download it from My Orders.");
    } else {
      await notify(tx, userId, `Order #${order.id} placed`, "Complete the UPI payment from My Orders. It is confirmed after we verify it.");
    }
    return { orderId: order.id };
  }, { timeout: 15000 });
}

/** Stock and catalogue details for the pharmacist's medicine search. */
export async function rxProducts(q: string) {
  const rows = await db.product.findMany({
    where: { active: true, ...(q ? { OR: ["name", "sku", "brand", "composition"].map((f) => ({ [f]: { contains: q, mode: "insensitive" as const } })) } : {}) },
    select: { id: true, name: true, sku: true, brand: true, composition: true, packSize: true, mrp: true, price: true, gstRate: true, hsn: true, requiresRx: true, onlineSale: true },
    orderBy: { name: "asc" }, take: 20,
  });
  const stock = await stockFor(rows.map((r) => r.id));
  return rows.map((r) => ({ ...r, stock: stock.get(r.id) ?? 0 }));
}
