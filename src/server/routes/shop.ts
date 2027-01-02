import QRCode from "qrcode";
import { z } from "zod";
import { can, isStaff } from "../auth";
import { db, Prisma } from "../db";
import { fail, id, page, parse, phone, required, text } from "../http";
import { route } from "../router";
import { location } from "./local-delivery";
import { saveFile, uploaded } from "../services/files";
import { defaultBranch, stockFor, today } from "../services/inventory";
import { invoicePdf } from "../services/invoice";
import { changeStatus, placeOrder, quote } from "../services/orders";
import { getSettings } from "../services/settings";

export async function withStock<T extends { id: number; images: { id: number; fileId: number; position: number }[] }>(products: T[]) {
  const stock = await stockFor(products.map((p) => p.id));
  return products.map((p) => ({ ...p, stock: stock.get(p.id) ?? 0 }));
}
const include = { category: true, images: { orderBy: { position: "asc" as const } } };

route("GET", "/store", "public", () => getSettings());
route("GET", "/categories", "public", () => db.category.findMany({ orderBy: { name: "asc" }, include: { _count: { select: { products: { where: { active: true, parentId: null } } } } } }));

route("GET", "/products", "public", async (c) => {
  const q = c.query.get("q")?.trim().slice(0, 100);
  const where: Prisma.ProductWhereInput = { active: true, parentId: null }; // pack sizes are chosen on the product page
  if (q) where.OR = ["name", "brand", "composition", "barcode"].map((f) => ({ [f]: { contains: q, mode: "insensitive" } }));
  if (c.query.get("category")) where.categoryId = parse(id, c.query.get("category"));
  if (c.query.get("rx") === "yes") where.requiresRx = true;
  if (c.query.get("rx") === "no") where.requiresRx = false;
  if (c.query.get("inStock") === "yes") {
    const batches = { some: { quantity: { gt: 0 }, expiry: { gt: today() }, branchId: (await defaultBranch()).id } };
    where.AND = [{ OR: [{ batches }, { sizes: { some: { active: true, batches } } }] }];
  }
  const sorts: Record<string, Prisma.ProductOrderByWithRelationInput> = { name: { name: "asc" }, priceAsc: { price: "asc" }, priceDesc: { price: "desc" }, new: { id: "desc" } };
  const [rows, total] = await Promise.all([
    db.product.findMany({ where, include, orderBy: [sorts[c.query.get("sort") ?? ""] ?? sorts.name, { id: "asc" }], ...page(c.query, 24) }),
    db.product.count({ where }),
  ]);
  const sizes = await withStock(await db.product.findMany({ where: { active: true, parentId: { in: rows.map((p) => p.id) } }, include }));
  const listed = (await withStock(rows)).map((p) => {
    const own = sizes.filter((s) => s.parentId === p.id);
    return { ...p, sizeCount: own.length ? own.length + 1 : 0, otherSizeInStock: own.some((s) => s.stock > 0) };
  });
  return { rows: listed, total, pageSize: 24 };
});

route("GET", "/products/:id", "public", async (c) => {
  const p = await db.product.findFirst({ where: { id: parse(id, c.params.id), active: true }, include });
  if (!p) return fail(404, "Product not found");
  const main = p.parentId ? await db.product.findFirst({ where: { id: p.parentId, active: true }, include }) : p;
  if (!main) return fail(404, "Product not found");
  const others = await db.product.findMany({ where: { parentId: main.id, active: true }, include, orderBy: { id: "asc" } });
  // A size without its own photos shows the main product's photos.
  const family = await withStock([main, ...others].map((x) => (x.images.length ? x : { ...x, images: main.images })));
  return { ...family.find((x) => x.id === p.id)!, mainId: main.id, sizes: others.length ? family : [] };
});

route("GET", "/files/:id", "public", async (c) => {
  const f = await db.file.findUnique({ where: { id: parse(id, c.params.id) } });
  if (!f) return fail(404, "File not found");
  if (f.isPrivate && !(c.user && (c.user.id === f.ownerId || (isStaff(c.user.role) && can(c.user.role, "prescriptions"))))) fail(404, "File not found");
  return new Response(new Uint8Array(f.data), {
    headers: { "content-type": f.mime, "cache-control": f.isPrivate ? "private, no-store" : "public, max-age=86400",
      "content-disposition": f.mime === "application/pdf" ? "attachment" : "inline" },
  });
});

route("POST", "/tickets", "public", async (c) => {
  const v = parse(z.object({ name: required(80), contact: required(100), message: required(2000) }), await c.json());
  if ((await db.ticket.count({ where: { contact: v.contact, createdAt: { gt: new Date(Date.now() - 36e5) } } })) >= 5) fail(429, "Too many messages. Please call the store.");
  await db.ticket.create({ data: v });
});

/* Cart and wishlist */
const oneProduct = z.object({ productId: id, quantity: z.number().int().min(1).max(100) });
const cartView = async (userId: number, coupon?: string | null, buyNow?: z.infer<typeof oneProduct>) => {
  const q = await quote(userId, coupon, undefined, buyNow);
  const stock = await stockFor(q.items.map((i) => i.productId));
  const parents = await db.productImage.findMany({ where: { productId: { in: q.items.flatMap((i) => i.product.parentId ?? []) } }, orderBy: { position: "asc" } });
  const items = q.items.map((i) => {
    const own = i.product.images, main = parents.find((x) => x.productId === i.product.parentId);
    return { ...i, product: { ...i.product, images: own.length || !main ? own : [main] }, stock: stock.get(i.productId) ?? 0 };
  });
  return { ...q, items };
};
route("GET", "/cart", "user", (c) => cartView(c.user.id, c.query.get("coupon")));
route("GET", "/buy-now", "user", (c) => cartView(c.user.id, c.query.get("coupon"),
  parse(oneProduct, { productId: Number(c.query.get("productId")), quantity: Number(c.query.get("quantity")) })));
route("PUT", "/cart", "user", async (c) => {
  const v = parse(z.object({ productId: id, quantity: z.number().int().min(0).max(100) }), await c.json());
  const key = { userId: c.user.id, productId: v.productId };
  if (!v.quantity) await db.cartItem.deleteMany({ where: key });
  else {
    const p = await db.product.findFirst({ where: { id: v.productId, active: true, onlineSale: true } });
    if (!p) fail(409, "This product is not available for online sale");
    if (v.quantity > ((await stockFor([v.productId])).get(v.productId) ?? 0)) fail(409, "Not enough stock");
    await db.cartItem.upsert({ where: { userId_productId: key }, create: { ...key, quantity: v.quantity }, update: { quantity: v.quantity } });
  }
  return cartView(c.user.id);
});

route("GET", "/wishlist", "user", async (c) => {
  const w = await db.wishlistItem.findMany({ where: { userId: c.user.id } });
  return withStock(await db.product.findMany({ where: { id: { in: w.map((x) => x.productId) }, active: true }, include }));
});
route("PUT", "/wishlist", "user", async (c) => {
  const v = parse(z.object({ productId: id, saved: z.boolean() }), await c.json());
  const key = { userId: c.user.id, productId: v.productId };
  if (v.saved) await db.wishlistItem.upsert({ where: { userId_productId: key }, create: key, update: {} });
  else await db.wishlistItem.deleteMany({ where: key });
});

/* Addresses */
const address = z.object({
  name: required(80), phone, line1: required(200), line2: text(200).default(""), city: required(80), state: required(80),
  pincode: z.string().trim().regex(/^\d{6}$/, "Enter a 6-digit pincode"),
});
route("GET", "/addresses", "user", (c) => db.address.findMany({ where: { userId: c.user.id }, orderBy: { id: "desc" } }));
route("POST", "/addresses", "user", async (c) => db.address.create({ data: { ...parse(address, await c.json()), userId: c.user.id } }));
route("PUT", "/addresses/:id", "user", async (c) => db.address.update({ where: { id: parse(id, c.params.id), userId: c.user.id }, data: parse(address, await c.json()) }));
route("DELETE", "/addresses/:id", "user", async (c) => { await db.address.delete({ where: { id: parse(id, c.params.id), userId: c.user.id } }); });

/* Prescriptions */
route("GET", "/prescriptions", "user", (c) => db.prescription.findMany({ where: { userId: c.user.id }, orderBy: { id: "desc" } }));
route("POST", "/prescriptions", "user", async (c) => {
  const [f] = await uploaded(await c.form(), "file");
  if ((await db.prescription.count({ where: { userId: c.user.id, createdAt: { gt: new Date(Date.now() - 864e5) } } })) >= 10) fail(429, "Daily upload limit reached");
  return db.$transaction(async (tx) => {
    const file = await saveFile(f.name, f.data, { pdf: true, isPrivate: true, ownerId: c.user.id }, tx);
    return tx.prescription.create({ data: { userId: c.user.id, fileId: file.id } });
  });
});

/* Orders */
route("POST", "/orders", "user", async (c) => {
  const v = parse(z.object({
    addressId: id, paymentMethod: z.enum(["COD", "UPI"]), couponCode: text(30).optional(),
    prescriptionId: id.optional(), idempotencyKey: z.string().min(8).max(80),
    delivery: z.enum(["PIN", "LOCAL"]).optional(), location: location.optional(), buyNow: oneProduct.optional(),
  }), await c.json());
  return placeOrder(c.user.id, v);
});
route("GET", "/orders", "user", async (c) => {
  const where = { userId: c.user.id };
  const [rows, total] = await Promise.all([
    db.order.findMany({ where, include: { items: true }, orderBy: { id: "desc" }, ...page(c.query) }),
    db.order.count({ where }),
  ]);
  return { rows, total, pageSize: 20 };
});

const own = async (userId: number, raw: string) =>
  (await db.order.findFirst({ where: { id: parse(id, raw), userId }, include: { items: true, events: { orderBy: { id: "asc" } }, invoice: true } })) ?? fail(404, "Order not found");

route("GET", "/orders/:id", "user", async (c) => {
  const order = await own(c.user.id, c.params.id);
  const s = await getSettings();
  let upi = null;
  if (order.paymentMethod === "UPI" && order.paymentStatus === "UNPAID" && order.status !== "CANCELLED" && s.upiId) {
    const link = `upi://pay?pa=${encodeURIComponent(s.upiId)}&pn=${encodeURIComponent(s.upiName || s.storeName)}&am=${(order.total / 100).toFixed(2)}&cu=INR&tn=${encodeURIComponent(`Order ${order.id}`)}`;
    upi = { link, upiId: s.upiId, qr: await QRCode.toDataURL(link, { width: 260 }) };
  }
  return { ...order, upi };
});
route("GET", "/orders/:id/invoice", "user", async (c) => invoicePdf((await own(c.user.id, c.params.id)).id));

route("POST", "/orders/:id/payment", "user", async (c) => {
  const o = await own(c.user.id, c.params.id);
  const v = parse(z.object({ upiRef: z.string().trim().regex(/^\d{12}$/, "Enter the 12-digit UPI reference (UTR) number") }), await c.json());
  const done = await db.order.updateMany({ where: { id: o.id, paymentMethod: "UPI", paymentStatus: "UNPAID", status: { not: "CANCELLED" } }, data: { upiRef: v.upiRef, paymentStatus: "SUBMITTED" } });
  if (!done.count) fail(409, "Payment cannot be submitted for this order");
});

route("POST", "/orders/:id/cancel", "user", async (c) => {
  const o = await own(c.user.id, c.params.id);
  const v = parse(z.object({ reason: required(300) }), await c.json());
  if (!["PENDING", "CONFIRMED", "PROCESSING"].includes(o.status)) fail(409, "This order can no longer be cancelled online");
  await changeStatus(o.id, "CANCELLED", c.user.id, { note: v.reason });
});
route("POST", "/orders/:id/return", "user", async (c) => {
  const o = await own(c.user.id, c.params.id);
  const v = parse(z.object({ reason: required(300) }), await c.json());
  const delivered = [...o.events].reverse().find((e) => e.status === "DELIVERED");
  const { returnDays } = await getSettings();
  if (o.status !== "DELIVERED" || !delivered || Date.now() - delivered.createdAt.getTime() > returnDays * 864e5) fail(409, "The return period for this order is over");
  if (o.events.some((e) => e.status === "RETURN_REQUESTED")) fail(409, "A return was already requested");
  await changeStatus(o.id, "RETURN_REQUESTED", c.user.id, { note: v.reason });
});
route("POST", "/orders/:id/reorder", "user", async (c) => {
  const o = await own(c.user.id, c.params.id);
  const stock = await stockFor(o.items.map((i) => i.productId));
  const skipped: string[] = [];
  for (const i of o.items) {
    const p = await db.product.findFirst({ where: { id: i.productId, active: true, onlineSale: true } });
    const quantity = Math.min(i.quantity, stock.get(i.productId) ?? 0);
    if (!p || !quantity) { skipped.push(i.name); continue; }
    const key = { userId: c.user.id, productId: i.productId };
    await db.cartItem.upsert({ where: { userId_productId: key }, create: { ...key, quantity }, update: { quantity } });
  }
  return { skipped };
});

/* Notifications */
route("GET", "/notifications", "user", (c) => db.notification.findMany({ where: { userId: c.user.id }, orderBy: { id: "desc" }, take: 100 }));
route("POST", "/notifications/read", "user", async (c) => { await db.notification.updateMany({ where: { userId: c.user.id }, data: { read: true } }); });
