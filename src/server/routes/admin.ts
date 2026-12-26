import { z } from "zod";
import { can, hashPassword, type Permission } from "../auth";
import { db, Prisma } from "../db";
import { fail, id, page, paise, parse, phone, required, text } from "../http";
import { route, type Ctx } from "../router";
import { moveStock, receiveStock, stockFor, today } from "../services/inventory";
import { invoicePdf } from "../services/invoice";
import { changeStatus, FLOW, NEXT, notify } from "../services/orders";
import { paymentSchema, saveSettings, settingsSchema } from "../services/settings";
import { sheetResponse } from "../services/sheets";
import { log } from "./log";

const paged = async (c: Ctx, model: { findMany: (a: never) => Promise<unknown[]>; count: (a: never) => Promise<number> }, args: { where?: object; [k: string]: unknown }) => {
  const [rows, total] = await Promise.all([model.findMany({ ...args, ...page(c.query) } as never), model.count({ where: args.where } as never)]);
  return { rows, total, pageSize: 20 };
};
const search = (c: Ctx, fields: string[]) => {
  const q = c.query.get("q")?.trim();
  return q ? { OR: fields.map((f) => ({ [f]: { contains: q, mode: "insensitive" } })) } : {};
};

/** List, create, update and delete for simple records. */
function crud(name: string, permission: Permission, model: any, schema: z.ZodType, searchable: string[], include?: object) {
  route("GET", `/admin/${name}`, permission, (c) => paged(c, model, { where: search(c, searchable), orderBy: { id: "desc" }, include }));
  route("POST", `/admin/${name}`, permission, async (c) => {
    const row = await model.create({ data: parse(schema, await c.json()) });
    await log(c, `${name.toUpperCase()}_CREATE`, String(row.id));
    return row;
  });
  route("PUT", `/admin/${name}/:id`, permission, async (c) => {
    const row = await model.update({ where: { id: parse(id, c.params.id) }, data: parse(schema, await c.json()) });
    await log(c, `${name.toUpperCase()}_UPDATE`, String(row.id));
    return row;
  });
  route("DELETE", `/admin/${name}/:id`, permission, async (c) => {
    await model.delete({ where: { id: parse(id, c.params.id) } });
    await log(c, `${name.toUpperCase()}_DELETE`, c.params.id);
  });
}

crud("categories", "catalog", db.category, z.object({ name: required(80), description: text(300).default("") }), ["name"]);
crud("suppliers", "purchases", db.supplier, z.object({ name: required(120), phone: text(20).default(""), email: text().default(""), gstin: text(20).default(""), drugLicence: text(100).default(""), address: text(300).default("") }), ["name", "phone", "gstin"]);
crud("discounts", "discounts", db.coupon, z.object({
  code: required(30).transform((s) => s.toUpperCase()), type: z.enum(["PERCENT", "FLAT"]), value: paise.positive(), minOrder: paise.default(0),
  active: z.boolean().default(true), expiresAt: z.union([z.literal(""), z.iso.date()]).nullish().transform((d) => (d ? new Date(`${d}T23:59:59+05:30`) : null)),
}).refine((v) => v.type !== "PERCENT" || v.value <= 90, { message: "Percentage must be 90 or less", path: ["value"] }), ["code"]);

/* Branches: exactly one is the default that serves online orders. */
const branchSchema = z.object({ name: required(80), address: text(300).default(""), phone: text(20).default(""), isDefault: z.boolean().default(false), active: z.boolean().default(true) });
route("GET", "/admin/branches", "inventory", (c) => paged(c, db.branch as never, { where: search(c, ["name"]), orderBy: { id: "asc" } }));
const saveBranch = async (c: Ctx, branchId?: number) => {
  const data = parse(branchSchema, await c.json());
  return db.$transaction(async (tx) => {
    if (data.isDefault && !data.active) fail(400, "The default branch must be active");
    if (branchId && !data.isDefault && (await tx.branch.findUniqueOrThrow({ where: { id: branchId } })).isDefault) fail(400, "Make another branch the default first");
    if (data.isDefault) await tx.branch.updateMany({ data: { isDefault: false } });
    return branchId ? tx.branch.update({ where: { id: branchId }, data }) : tx.branch.create({ data });
  });
};
route("POST", "/admin/branches", "owner", (c) => saveBranch(c));
route("PUT", "/admin/branches/:id", "owner", (c) => saveBranch(c, parse(id, c.params.id)));
route("DELETE", "/admin/branches/:id", "owner", async (c) => {
  const b = await db.branch.findUniqueOrThrow({ where: { id: parse(id, c.params.id) } });
  if (b.isDefault) fail(400, "The default branch cannot be deleted");
  await db.branch.delete({ where: { id: b.id } });
});

/* Inventory, batches, expiry */
route("GET", "/admin/inventory", "inventory", async (c) => {
  const branchId = c.query.get("branch") ? parse(id, c.query.get("branch")) : undefined;
  const products = await db.product.findMany({ where: { active: true, ...search(c, ["name", "sku"]) }, orderBy: { name: "asc" } });
  const stock = await stockFor(products.map((p) => p.id), branchId);
  let rows = products.map((p) => ({ id: p.id, sku: p.sku, name: p.name, lowStockAt: p.lowStockAt, stock: stock.get(p.id) ?? 0 }));
  if (c.query.get("low")) rows = rows.filter((r) => r.stock <= r.lowStockAt);
  const { skip, take } = page(c.query);
  return { rows: rows.slice(skip, skip + take), total: rows.length, pageSize: take };
});
route("GET", "/admin/batches", "inventory", async (c) => {
  const where: Prisma.BatchWhereInput = {};
  const q = c.query.get("q")?.trim();
  if (q) where.OR = [{ batchNo: { contains: q, mode: "insensitive" } }, { product: { name: { contains: q, mode: "insensitive" } } }];
  const days = c.query.get("expiring");
  if (days === "expired") where.expiry = { lte: today() };
  else if (days) where.expiry = { gt: today(), lte: new Date(today().getTime() + Number(days) * 864e5) };
  if (days) where.quantity = { gt: 0 };
  return paged(c, db.batch as never, { where, orderBy: { expiry: "asc" }, include: { product: true, branch: true } });
});
route("POST", "/admin/batches", "inventory", async (c) => {
  const v = parse(z.object({ productId: id, branchId: id, batchNo: required(60), expiry: z.iso.date(), quantity: z.coerce.number().int().positive(), costPrice: paise.default(0) }), await c.json());
  if (new Date(v.expiry) <= today()) fail(400, "This batch has already expired");
  const b = await db.$transaction((tx) => receiveStock(tx, { ...v, expiry: new Date(v.expiry) }, "MANUAL", "", c.user.id));
  await log(c, "STOCK_ADD", `batch ${b.id} +${v.quantity}`);
  return b;
});
route("POST", "/admin/batches/:id/adjust", "inventory", async (c) => {
  const v = parse(z.object({ change: z.coerce.number().int().refine((n) => n !== 0, "Cannot be zero"), reason: required(200) }), await c.json());
  const b = await db.$transaction((tx) => moveStock(tx, parse(id, c.params.id), v.change, "ADJUST", v.reason, c.user.id));
  await log(c, "STOCK_ADJUST", `batch ${b.id} ${v.change}: ${v.reason}`);
  return b;
});
route("GET", "/admin/movements", "inventory", async (c) => {
  const where = c.query.get("product") ? { productId: parse(id, c.query.get("product")) } : {};
  const r = await paged(c, db.stockMovement as never, { where, orderBy: { id: "desc" } });
  const rows = r.rows as { productId: number }[];
  const names = await db.product.findMany({ where: { id: { in: rows.map((x) => x.productId) } }, select: { id: true, name: true } });
  return { ...r, rows: rows.map((x) => ({ ...x, product: names.find((n) => n.id === x.productId)?.name })) };
});

/* Purchases add stock in the same transaction. */
route("GET", "/admin/purchases", "purchases", (c) => paged(c, db.purchase as never, { where: search(c, ["invoiceNo"]), include: { supplier: true }, orderBy: { id: "desc" } }));
route("POST", "/admin/purchases", "purchases", async (c) => {
  const v = parse(z.object({
    supplierId: id, branchId: id, invoiceNo: required(60),
    items: z.array(z.object({ sku: required(60), batchNo: required(60), expiry: z.iso.date(), quantity: z.coerce.number().int().positive(), costPrice: paise })).min(1).max(100),
  }), await c.json());
  const total = v.items.reduce((s, i) => s + i.quantity * i.costPrice, 0);
  const purchase = await db.$transaction(async (tx) => {
    const p = await tx.purchase.create({ data: { ...v, total, items: v.items } });
    for (const item of v.items) {
      const product = await tx.product.findUnique({ where: { sku: item.sku } });
      if (!product) fail(400, `No product with SKU ${item.sku}`);
      if (new Date(item.expiry) <= today()) fail(400, `${item.sku}: batch has already expired`);
      await receiveStock(tx, { ...item, productId: product!.id, branchId: v.branchId, expiry: new Date(item.expiry) }, "PURCHASE", `purchase:${p.id}`, c.user.id);
    }
    return p;
  });
  await log(c, "PURCHASE", `${purchase.invoiceNo}`);
  return purchase;
});

/* Orders, payments, delivery, invoices */
const orderInclude = { items: true, user: { select: { name: true, phone: true } }, events: { orderBy: { id: "asc" as const } }, prescription: true, invoice: true };
route("GET", "/admin/orders", "orders", (c) => {
  const where: Prisma.OrderWhereInput = {};
  const status = c.query.get("status"), q = c.query.get("q")?.trim();
  if (status) where.status = { in: status.split(",") };
  if (c.query.get("payment")) where.paymentStatus = c.query.get("payment")!;
  if (q) where.OR = [{ id: /^\d{1,9}$/.test(q) ? Number(q) : -1 }, { user: { phone: { contains: q } } }, { user: { name: { contains: q, mode: "insensitive" } } }];
  return paged(c, db.order as never, { where, include: orderInclude, orderBy: { id: "desc" } });
});
route("GET", "/admin/orders/:id", "orders", async (c) => {
  const o = await db.order.findUniqueOrThrow({ where: { id: parse(id, c.params.id) }, include: orderInclude });
  return { ...o, next: NEXT[o.status] ?? [] };
});
route("GET", "/admin/orders/:id/invoice", "orders", (c) => invoicePdf(parse(id, c.params.id)));
route("POST", "/admin/orders/:id/status", "orders", async (c) => {
  const v = parse(z.object({ status: z.enum([...FLOW, "CANCELLED", "RETURNED"]), note: text(300).optional(), restock: z.boolean().optional() }), await c.json());
  const o = await changeStatus(parse(id, c.params.id), v.status, c.user.id, v);
  await log(c, "ORDER_STATUS", `#${o.id} ${v.status}`);
  return o;
});
route("POST", "/admin/orders/:id/delivery", "delivery", async (c) => {
  const v = parse(z.object({ deliveryName: required(80), deliveryPhone: phone }), await c.json());
  const o = await db.order.update({ where: { id: parse(id, c.params.id) }, data: v });
  await log(c, "DELIVERY_ASSIGN", `#${o.id} ${v.deliveryName}`);
  return o;
});
route("POST", "/admin/orders/:id/payment", "payments", async (c) => {
  const v = parse(z.object({ action: z.enum(["APPROVE", "REJECT", "REFUNDED"]) }), await c.json());
  const orderId = parse(id, c.params.id);
  const from = v.action === "REFUNDED" ? ["REFUND_DUE", "REFUND_CHECK"] : ["SUBMITTED"];
  const data = { APPROVE: { paymentStatus: "PAID" }, REJECT: { paymentStatus: "UNPAID", upiRef: null }, REFUNDED: { paymentStatus: "REFUNDED" } }[v.action];
  await db.$transaction(async (tx) => {
    const done = await tx.order.updateMany({ where: { id: orderId, paymentStatus: { in: from } }, data });
    if (!done.count) fail(409, "This payment has already been handled");
    const o = await tx.order.findUniqueOrThrow({ where: { id: orderId } });
    await notify(tx, o.userId, `Order #${o.id} payment`, { APPROVE: "Your payment is verified.", REJECT: "We could not verify your payment. Check the reference number and submit again.", REFUNDED: "Your refund has been sent." }[v.action]);
  });
  await log(c, `PAYMENT_${v.action}`, `#${orderId}`);
});
route("GET", "/admin/invoices", "orders", (c) => {
  const q = c.query.get("q");
  return paged(c, db.invoice as never, { where: q && /^\d{1,9}$/.test(q) ? { orderId: Number(q) } : {}, include: { order: { include: { user: { select: { name: true, phone: true } } } } }, orderBy: { id: "desc" } });
});

/* Prescriptions */
route("GET", "/admin/prescriptions", "prescriptions", (c) =>
  paged(c, db.prescription as never, { where: c.query.get("status") ? { status: c.query.get("status")! } : {}, include: { user: { select: { name: true, phone: true } }, orders: { select: { id: true, items: true } } }, orderBy: { id: "desc" } }));
route("POST", "/admin/prescriptions/:id", "prescriptions", async (c) => {
  const v = parse(z.object({ status: z.enum(["APPROVED", "REJECTED"]), note: text(300).default("") }), await c.json());
  if (v.status === "REJECTED" && !v.note) fail(400, "Give a reason for rejection");
  const rxId = parse(id, c.params.id);
  await db.$transaction(async (tx) => {
    const done = await tx.prescription.updateMany({ where: { id: rxId, status: "PENDING" }, data: v });
    if (!done.count) fail(409, "This prescription was already reviewed");
    const rx = await tx.prescription.findUniqueOrThrow({ where: { id: rxId } });
    await notify(tx, rx.userId, `Prescription ${v.status.toLowerCase()}`, v.note || "Reviewed by our pharmacist.");
  });
  await log(c, `RX_${v.status}`, String(rxId));
});

/* Customers, staff */
const userFields = { id: true, name: true, phone: true, email: true, role: true, active: true, createdAt: true, branchId: true };
route("GET", "/admin/customers", "customers", (c) => paged(c, db.user as never, { where: { role: "CUSTOMER", ...search(c, ["name", "phone", "email"]) }, select: { ...userFields, _count: { select: { orders: true } } }, orderBy: { id: "desc" } }));
route("POST", "/admin/customers/:id/active", "customers", async (c) => {
  const v = parse(z.object({ active: z.boolean() }), await c.json());
  await db.user.update({ where: { id: parse(id, c.params.id), role: "CUSTOMER" }, data: v });
  await log(c, v.active ? "CUSTOMER_ENABLE" : "CUSTOMER_BLOCK", c.params.id);
});

const staffSchema = z.object({
  name: required(80), email: z.string().trim().toLowerCase().email(), role: z.enum(["ADMIN", "MANAGER", "PHARMACIST", "STAFF"]),
  active: z.boolean().default(true), branchId: id.nullish().transform((v) => v ?? null), password: z.union([z.literal(""), z.string().min(10, "Use at least 10 characters").max(200)]).optional(),
});
route("GET", "/admin/staff", "owner", (c) => paged(c, db.user as never, { where: { role: { not: "CUSTOMER" }, ...search(c, ["name", "email"]) }, select: userFields, orderBy: { id: "asc" } }));
route("POST", "/admin/staff", "owner", async (c) => {
  const { password, ...v } = parse(staffSchema, await c.json());
  if (!password) fail(400, "password: Required");
  const u = await db.user.create({ data: { ...v, passwordHash: hashPassword(password!) }, select: userFields });
  await log(c, "STAFF_CREATE", v.email);
  return u;
});
route("PUT", "/admin/staff/:id", "owner", async (c) => {
  const { password, ...v } = parse(staffSchema, await c.json());
  const uid = parse(id, c.params.id);
  if (uid === c.user.id && (v.role !== "ADMIN" || !v.active)) fail(400, "You cannot remove your own admin access");
  const u = await db.user.update({ where: { id: uid, role: { not: "CUSTOMER" } }, data: { ...v, ...(password ? { passwordHash: hashPassword(password) } : {}) }, select: userFields });
  if (password || !v.active) await db.session.deleteMany({ where: { userId: uid } });
  await log(c, "STAFF_UPDATE", v.email);
  return u;
});

/* Settings, support, notifications, logs */
route("PUT", "/admin/settings", "owner", async (c) => { await saveSettings(parse(settingsSchema.partial(), await c.json())); await log(c, "SETTINGS"); });
route("PUT", "/admin/payment-settings", "owner", async (c) => {
  const v = parse(paymentSchema, await c.json());
  if (v.upiEnabled && !v.upiId) fail(400, "Add your UPI ID before turning UPI on");
  await saveSettings(v);
  await log(c, "PAYMENT_SETTINGS", v.upiId);
});
route("GET", "/admin/tickets", "support", (c) => paged(c, db.ticket as never, { where: search(c, ["name", "contact", "message"]), orderBy: { id: "desc" } }));
route("POST", "/admin/tickets/:id/close", "support", async (c) => { await db.ticket.update({ where: { id: parse(id, c.params.id) }, data: { status: "CLOSED" } }); });
route("POST", "/admin/notifications", "support", async (c) => {
  const v = parse(z.object({ title: required(100), body: required(500) }), await c.json());
  const users = await db.user.findMany({ where: { role: "CUSTOMER", active: true }, select: { id: true } });
  await db.notification.createMany({ data: users.map((u) => ({ userId: u.id, ...v })) });
  await log(c, "BROADCAST", v.title);
  return { sent: users.length };
});
route("GET", "/admin/logs", "owner", async (c) => {
  const r = await paged(c, db.activityLog as never, { where: search(c, ["action", "detail"]), orderBy: { id: "desc" } });
  const rows = r.rows as { userId: number | null }[];
  const users = await db.user.findMany({ where: { id: { in: rows.map((x) => x.userId ?? 0) } }, select: { id: true, name: true, email: true } });
  return { ...r, rows: rows.map((x) => ({ ...x, user: users.find((u) => u.id === x.userId)?.email })) };
});

/* Dashboard and reports: computed from database records only */
route("GET", "/admin/dashboard", "dashboard", async (c) => {
  const start = new Date(today().getTime() - 5.5 * 36e5);
  const products = await db.product.findMany({ where: { active: true }, select: { id: true, lowStockAt: true } });
  const stock = await stockFor(products.map((p) => p.id));
  const money = can(c.user.role, "reports");
  return {
    ordersToday: await db.order.count({ where: { createdAt: { gte: start } } }),
    pendingOrders: await db.order.count({ where: { status: "PENDING" } }),
    pendingPrescriptions: await db.prescription.count({ where: { status: "PENDING" } }),
    paymentsToVerify: await db.order.count({ where: { paymentStatus: "SUBMITTED" } }),
    lowStock: products.filter((p) => (stock.get(p.id) ?? 0) <= p.lowStockAt).length,
    expiringIn90Days: await db.batch.count({ where: { quantity: { gt: 0 }, expiry: { gt: today(), lte: new Date(today().getTime() + 90 * 864e5) } } }),
    products: products.length,
    customers: await db.user.count({ where: { role: "CUSTOMER" } }),
    ...(money ? { salesToday: (await db.order.aggregate({ _sum: { total: true }, where: { status: { in: ["DELIVERED", "RETURN_REQUESTED"] }, events: { some: { status: "DELIVERED", createdAt: { gte: start } } } } }))._sum.total ?? 0 } : {}),
  };
});

const REPORTS: Record<string, (from: Date, to: Date) => Promise<Record<string, unknown>[]>> = {
  sales: (from, to) => db.$queryRaw`
    SELECT to_char(("createdAt" + interval '330 minutes')::date, 'YYYY-MM-DD') AS date, count(*)::int AS orders,
      (sum(total)/100.0)::float AS "salesRs", (sum(discount)/100.0)::float AS "discountRs"
    FROM "Order" WHERE status IN ('DELIVERED','RETURN_REQUESTED') AND "createdAt" >= ${from} AND "createdAt" < ${to} GROUP BY 1 ORDER BY 1`,
  products: (from, to) => db.$queryRaw`
    SELECT i.name AS product, sum(i.quantity)::int AS units, (sum(i.quantity*i.price)/100.0)::float AS "grossRs"
    FROM "OrderItem" i JOIN "Order" o ON o.id = i."orderId"
    WHERE o.status IN ('DELIVERED','RETURN_REQUESTED') AND o."createdAt" >= ${from} AND o."createdAt" < ${to} GROUP BY 1 ORDER BY units DESC`,
  gst: (from, to) => db.$queryRaw`
    SELECT i."gstRate" AS "gstPercent", (sum(i.quantity*i.price*(1 - o.discount::float/o.subtotal))/100.0)::numeric(14,2)::float AS "valueInclTaxRs",
      (sum(i.quantity*i.price*(1 - o.discount::float/o.subtotal) * i."gstRate"/(100.0+i."gstRate"))/100.0)::numeric(14,2)::float AS "taxRs"
    FROM "OrderItem" i JOIN "Order" o ON o.id = i."orderId"
    WHERE o.status IN ('DELIVERED','RETURN_REQUESTED') AND o."createdAt" >= ${from} AND o."createdAt" < ${to} GROUP BY 1 ORDER BY 1`,
  stock: () => db.$queryRaw`
    SELECT p.sku, p.name AS product, b."batchNo", to_char(b.expiry,'YYYY-MM-DD') AS expiry, br.name AS branch, b.quantity,
      (b.quantity*b."costPrice"/100.0)::float AS "costValueRs"
    FROM "Batch" b JOIN "Product" p ON p.id=b."productId" JOIN "Branch" br ON br.id=b."branchId" WHERE b.quantity > 0 ORDER BY b.expiry`,
};
route("GET", "/admin/reports/:type", "reports", async (c) => {
  const build = REPORTS[c.params.type] ?? fail(404, "Unknown report");
  const day = (key: string, fallback: Date) => (c.query.get(key) ? new Date(`${parse(z.iso.date(), c.query.get(key))}T00:00:00+05:30`) : fallback);
  const rows = await build(day("from", new Date(Date.now() - 30 * 864e5)), new Date(day("to", new Date()).getTime() + 864e5));
  return c.query.get("format") ? sheetResponse(`${c.params.type}-report`, c.query.get("format"), Object.keys(rows[0] ?? { "No data": "" }), rows) : { rows };
});
