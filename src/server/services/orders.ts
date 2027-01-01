import { db, type Tx } from "../db";
import { fail } from "../http";
import { defaultBranch, moveStock, today } from "./inventory";
import { checkLocal, type Point } from "./local-delivery";
import { getSettings } from "./settings";

export const FLOW = ["PENDING", "CONFIRMED", "PROCESSING", "PACKED", "OUT_FOR_DELIVERY", "DELIVERED"];
export const NEXT: Record<string, string[]> = {
  PENDING: ["CONFIRMED", "CANCELLED"], CONFIRMED: ["PROCESSING", "CANCELLED"], PROCESSING: ["PACKED", "CANCELLED"],
  PACKED: ["OUT_FOR_DELIVERY", "CANCELLED"], OUT_FOR_DELIVERY: ["DELIVERED", "CANCELLED"],
  DELIVERED: ["RETURN_REQUESTED"], RETURN_REQUESTED: ["RETURNED", "DELIVERED"], RETURNED: [], CANCELLED: [],
};

export async function couponDiscount(code: string, subtotal: number, tx: Tx = db) {
  const c = await tx.coupon.findUnique({ where: { code: code.toUpperCase() } });
  if (!c || !c.active || (c.expiresAt && c.expiresAt < new Date())) return fail(400, "Coupon is not valid");
  if (subtotal < c.minOrder) fail(400, `Coupon needs a minimum order of Rs. ${c.minOrder / 100}`);
  return Math.min(subtotal, c.type === "PERCENT" ? Math.floor((subtotal * c.value) / 100) : c.value);
}

type BuyNow = { productId: number; quantity: number };

/** Server-side price calculation shared by the cart preview and order placement. */
export async function quote(userId: number, couponCode?: string | null, tx: Tx = db, buyNow?: BuyNow) {
  // "Buy Now" prices just the chosen product and leaves the saved cart alone.
  const cart = buyNow ? [buyNow] : await tx.cartItem.findMany({ where: { userId }, orderBy: { productId: "asc" } });
  const products = await tx.product.findMany({ where: { id: { in: cart.map((c) => c.productId) } }, include: { images: { orderBy: { position: "asc" }, take: 1 } } });
  const items = cart.map((c) => ({ ...c, product: products.find((p) => p.id === c.productId)! })).filter((i) => i.product);
  const subtotal = items.reduce((s, i) => s + i.product.price * i.quantity, 0);
  const discount = couponCode && items.length ? await couponDiscount(couponCode, subtotal, tx) : 0;
  const s = await getSettings();
  const deliveryFee = !items.length || subtotal - discount >= s.freeDeliveryAbove ? 0 : s.deliveryFee;
  return { items, subtotal, discount, deliveryFee, total: subtotal - discount + deliveryFee };
}

type PlaceInput = { addressId: number; paymentMethod: "COD" | "UPI"; couponCode?: string; prescriptionId?: number; idempotencyKey: string; delivery?: "PIN" | "LOCAL"; location?: Point; buyNow?: BuyNow };

export async function placeOrder(userId: number, input: PlaceInput) {
  const s = await getSettings();
  if (input.paymentMethod === "COD" && !s.codEnabled) fail(400, "Cash on delivery is not available");
  if (input.paymentMethod === "UPI" && !(s.upiEnabled && s.upiId)) fail(400, "UPI payment is not available");

  return db.$transaction(async (tx) => {
    // One checkout at a time per customer, so a double click returns the same order.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(1, ${userId}::int)`;
    const key = { userId_idempotencyKey: { userId, idempotencyKey: input.idempotencyKey } };
    const existing = await tx.order.findUnique({ where: key });
    if (existing) return existing;

    const address = await tx.address.findFirst({ where: { id: input.addressId, userId } });
    if (!address) fail(400, "Choose a delivery address");
    let localDelivery: { method: "LOCAL_FAST"; distanceKm: number; minMinutes: number; maxMinutes: number } | undefined;
    if (input.delivery === "LOCAL") {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(3, 0)`; // keeps the busy limit exact
      const check = await checkLocal(address!.pincode, input.location, s.deliveryPincodes, tx);
      if (!check.available) return fail(409, check.reason);
      localDelivery = { method: "LOCAL_FAST", distanceKm: check.distanceKm, minMinutes: check.minMinutes, maxMinutes: check.maxMinutes };
    } else {
      const pins = s.deliveryPincodes.split(/[\s,]+/).filter(Boolean);
      if (pins.length && !pins.includes(address!.pincode)) fail(400, "We do not deliver to this pincode yet");
    }

    const q = await quote(userId, input.couponCode, tx, input.buyNow);
    if (!q.items.length) fail(400, "Your cart is empty");

    if (q.items.some((i) => i.product.requiresRx)) {
      const rx = input.prescriptionId && (await tx.prescription.findFirst({ where: { id: input.prescriptionId, userId, status: { in: ["PENDING", "APPROVED"] } } }));
      if (!rx) fail(400, "Upload and select a prescription for the prescription medicines in your cart");
    }

    const branch = await defaultBranch(tx);
    const lines = [];
    for (const { product: p, quantity } of q.items) { // sorted by productId: consistent lock order
      if (!p.active || !p.onlineSale) fail(409, `${p.name} is not available for online sale`);
      await tx.$queryRaw`SELECT id FROM "Batch" WHERE "productId" = ${p.id} AND "branchId" = ${branch.id} ORDER BY id FOR UPDATE`;
      const batches = await tx.batch.findMany({
        where: { productId: p.id, branchId: branch.id, quantity: { gt: 0 }, expiry: { gt: today() } },
        orderBy: [{ expiry: "asc" }, { id: "asc" }], // first expiry, first out
      });
      let left = quantity;
      const allocations: { batchId: number; batchNo: string; expiry: string; qty: number }[] = [];
      for (const b of batches) {
        if (!left) break;
        const qty = Math.min(left, b.quantity);
        allocations.push({ batchId: b.id, batchNo: b.batchNo, expiry: b.expiry.toISOString().slice(0, 10), qty });
        left -= qty;
      }
      if (left) fail(409, `Only ${quantity - left} of ${p.name} in stock`);
      lines.push({ productId: p.id, name: p.name, quantity, price: p.price, mrp: p.mrp, gstRate: p.gstRate, hsn: p.hsn, allocations });
    }

    const { id: _id, userId: _u, ...snapshot } = address!;
    const order = await tx.order.create({
      data: {
        userId, idempotencyKey: input.idempotencyKey, paymentMethod: input.paymentMethod,
        subtotal: q.subtotal, discount: q.discount, deliveryFee: q.deliveryFee, total: q.total,
        couponCode: q.discount ? input.couponCode!.toUpperCase() : null, address: localDelivery ? { ...snapshot, localDelivery } : snapshot,
        prescriptionId: q.items.some((i) => i.product.requiresRx) ? input.prescriptionId : null,
        items: { create: lines }, events: { create: { status: "PENDING", note: "Order placed" } },
      },
    });
    for (const l of lines) for (const a of l.allocations) await moveStock(tx, a.batchId, -a.qty, "SALE", `order:${order.id}`, userId);
    if (!input.buyNow) await tx.cartItem.deleteMany({ where: { userId } });
    await notify(tx, userId, `Order #${order.id} placed`, "We will confirm it shortly.");
    return order;
  }, { timeout: 15000 });
}

export const notify = (tx: Tx, userId: number, title: string, body: string) => tx.notification.create({ data: { userId, title, body } });

export async function changeStatus(orderId: number, status: string, actorId: number, opts: { note?: string; restock?: boolean } = {}) {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${orderId} FOR UPDATE`;
    const o = await tx.order.findUnique({ where: { id: orderId }, include: { items: true, prescription: true } });
    if (!o) return fail(404, "Order not found");
    if (!NEXT[o.status]?.includes(status)) fail(409, `An order cannot move from ${o.status} to ${status}`);
    if (status !== "CANCELLED" && o.status === "PENDING") {
      if (o.prescription && o.prescription.status !== "APPROVED") fail(409, "Approve the prescription before confirming this order");
      if (o.paymentMethod === "UPI" && o.paymentStatus !== "PAID") fail(409, "Verify the UPI payment before confirming this order");
    }
    if (status === "CANCELLED" && !opts.note) fail(400, "Give a reason for cancellation");

    // Medicines that have left the store are restocked only if staff say they are fit for resale.
    const restock = (status === "CANCELLED" && o.status !== "OUT_FOR_DELIVERY") || opts.restock === true;
    if (restock && (status === "CANCELLED" || status === "RETURNED")) {
      for (const item of o.items)
        for (const a of item.allocations as { batchId: number; qty: number }[])
          await moveStock(tx, a.batchId, a.qty, status === "CANCELLED" ? "CANCEL" : "RETURN", `order:${o.id}`, actorId);
    }

    let paymentStatus = o.paymentStatus;
    if (status === "DELIVERED" && o.paymentMethod === "COD") paymentStatus = "PAID";
    if ((status === "CANCELLED" || status === "RETURNED") && paymentStatus === "PAID") paymentStatus = "REFUND_DUE";
    else if (status === "CANCELLED" && paymentStatus === "SUBMITTED") paymentStatus = "REFUND_CHECK";

    const updated = await tx.order.update({
      where: { id: o.id },
      data: { status, paymentStatus, cancelReason: status === "CANCELLED" ? opts.note : o.cancelReason, events: { create: { status, note: opts.note ?? "" } } },
    });
    if (status === "CONFIRMED") await tx.invoice.upsert({ where: { orderId: o.id }, create: { orderId: o.id }, update: {} });
    // Prescription orders also announce their invoice.
    if (status === "CONFIRMED" && (await tx.rxRequest.count({ where: { orderId: o.id } }))) await notify(tx, o.userId, `Invoice ready for order #${o.id}`, "Download it from My Orders.");
    await notify(tx, o.userId, `Order #${o.id}: ${status.replaceAll("_", " ").toLowerCase()}`, opts.note || "Your order status has changed.");
    return updated;
  }, { timeout: 15000 });
}
