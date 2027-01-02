import { z } from "zod";
import { db, type Tx } from "../db";
import { fail, id, page, paise, parse, phone, required, text } from "../http";
import { route, type Ctx } from "../router";
import { uploaded } from "../services/files";
import { stockFor } from "../services/inventory";
import { notify } from "../services/orders";
import { getSettings } from "../services/settings";
import { addFiles, bill, checkPrescriptionAge, confirmQuote, OPEN, READY_MESSAGE, requestCode, rxProducts, SCHEDULES, type Quote, type QuoteLine } from "../services/rx";
import { log } from "./log";

const message = z.object({ text: required(1000) });
const include = { files: { orderBy: { id: "asc" as const } }, messages: { orderBy: { id: "asc" as const } } };

async function view(requestId: number, where: object = {}) {
  const r = await db.rxRequest.findFirst({ where: { id: requestId, ...where }, include });
  if (!r) return fail(404, "Request not found");
  const q = r.quote as unknown as Quote | null;
  const files = await db.file.findMany({ where: { id: { in: r.files.map((f) => f.fileId) } }, select: { id: true, name: true, mime: true } });
  const order = r.orderId ? await db.order.findUnique({ where: { id: r.orderId }, select: { id: true, status: true, paymentMethod: true, paymentStatus: true, total: true, invoice: { select: { id: true } } } }) : null;
  return {
    ...r, code: requestCode(r.id), files: r.files.map((f) => files.find((x) => x.id === f.fileId)!),
    // A quotation the customer asked to change is no longer on offer.
    quote: q && ["QUOTED", "ORDERED"].includes(r.status) ? { ...q, ...(await bill(q.lines)) } : null, draft: q, order,
  };
}
const list = async (where: object, c: Ctx) => {
  const [rows, total] = await Promise.all([
    db.rxRequest.findMany({ where, include: { messages: { orderBy: { id: "desc" }, take: 1 } }, orderBy: { id: "desc" }, ...page(c.query) }),
    db.rxRequest.count({ where }),
  ]);
  const orders = await db.order.findMany({ where: { id: { in: rows.flatMap((r) => (r.orderId ? [r.orderId] : [])) } }, select: { id: true, status: true } });
  return {
    total, pageSize: 20,
    rows: rows.map(({ quote: _q, messages, address: _a, ...r }) => ({
      ...r, code: requestCode(r.id), orderStatus: orders.find((o) => o.id === r.orderId)?.status ?? null,
      waitingReply: messages[0] ? !messages[0].fromPharmacy : false,
    })),
  };
};

/** Moves a request on only if it is still in one of the expected states. */
async function move(tx: Tx, requestId: number, from: string[], data: object, where: object = {}) {
  const done = await tx.rxRequest.updateMany({ where: { id: requestId, status: { in: from }, ...where }, data });
  if (!done.count) fail(409, "This request has already changed. Refresh and try again.");
  return tx.rxRequest.findUniqueOrThrow({ where: { id: requestId } });
}

/* Customer */
route("GET", "/rx", "user", (c) => list({ userId: c.user.id }, c));
route("GET", "/rx/:id", "user", async (c) => {
  const { draft: _d, ...r } = await view(parse(id, c.params.id), { userId: c.user.id });
  const s = await getSettings();
  return { ...r, contactPhone: s.phone };
});
route("POST", "/rx", "user", async (c) => {
  if (c.user.role !== "CUSTOMER") fail(403, "Log in as a customer");
  const form = await c.form();
  const v = parse(z.object({ patientName: required(80), mobile: phone, addressId: id, notes: text(1000).default("") }), Object.fromEntries(["patientName", "mobile", "addressId", "notes"].map((k) => [k, form.get(k) ?? undefined])));
  const files = await uploaded(form, "files");
  const address = await db.address.findFirst({ where: { id: v.addressId, userId: c.user.id } });
  if (!address) fail(400, "Choose a delivery address");
  if ((await db.rxRequest.count({ where: { userId: c.user.id, createdAt: { gt: new Date(Date.now() - 864e5) } } })) >= 10) fail(429, "Daily upload limit reached");
  const { id: _id, userId: _u, ...snapshot } = address!;
  return db.$transaction(async (tx) => {
    const r = await tx.rxRequest.create({ data: { userId: c.user.id, patientName: v.patientName, mobile: v.mobile, notes: v.notes, address: snapshot } });
    await addFiles(tx, r.id, c.user.id, files);
    await notify(tx, c.user.id, `Prescription ${requestCode(r.id)} submitted`, "Our pharmacist will review it.");
    return { id: r.id, code: requestCode(r.id) };
  });
});
/** A message to the pharmacist, optionally with more prescription pages. */
route("POST", "/rx/:id/reply", "user", async (c) => {
  const requestId = parse(id, c.params.id);
  const form = await c.form();
  const v = parse(message, { text: form.get("text") ?? "" });
  const files = form.getAll("files").some((f) => typeof f !== "string" && f.size > 0) ? await uploaded(form, "files") : [];
  await db.$transaction(async (tx) => {
    const r = await tx.rxRequest.findFirst({ where: { id: requestId, userId: c.user.id } });
    if (!r) return fail(404, "Request not found");
    if (!OPEN.includes(r.status)) fail(409, "This request is closed");
    if ((await tx.rxMessage.count({ where: { requestId, createdAt: { gt: new Date(Date.now() - 864e5) } } })) >= 30) fail(429, "Too many messages today");
    if (files.length) {
      // New pages need a fresh review, so any quotation on offer is withdrawn.
      await addFiles(tx, requestId, c.user.id, files);
      await move(tx, requestId, OPEN, { status: r.status === "SUBMITTED" ? "SUBMITTED" : "UNDER_REVIEW" });
    } else if (r.status === "CLARIFICATION") await move(tx, requestId, ["CLARIFICATION"], { status: "UNDER_REVIEW" });
    await tx.rxMessage.create({ data: { requestId, fromPharmacy: false, text: v.text } });
  });
});
route("POST", "/rx/:id/changes", "user", async (c) => {
  const requestId = parse(id, c.params.id), v = parse(message, await c.json());
  await db.$transaction(async (tx) => {
    await move(tx, requestId, ["QUOTED"], { status: "CHANGES_REQUESTED" }, { userId: c.user.id });
    await tx.rxMessage.create({ data: { requestId, fromPharmacy: false, text: `Requested changes: ${v.text}` } });
    await notify(tx, c.user.id, `Changes requested for ${requestCode(requestId)}`, "The pharmacist will review your request.");
  });
});
route("POST", "/rx/:id/confirm", "user", async (c) => {
  const v = parse(z.object({
    paymentMethod: z.enum(["COD", "UPI"]), delivery: z.enum(["PIN", "LOCAL"]).optional(),
    location: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }).optional(), expectedTotal: paise,
  }), await c.json());
  return confirmQuote(c.user.id, parse(id, c.params.id), v);
});

/* Pharmacy. Staff with prescription access may read; only a verified registered pharmacist may act. */
async function pharmacist(c: Ctx) {
  const profile = c.user.role === "PHARMACIST" ? await db.pharmacistProfile.findUnique({ where: { userId: c.user.id } }) : null;
  return profile ?? fail(403, "Only a verified registered pharmacist can do this");
}
route("GET", "/admin/rx", "prescriptions", async (c) => {
  const status = c.query.get("status");
  const data = await list(status ? { status } : {}, c);
  // Prescriptions sent with the upload form wait for review too. They are read from their own table, so nothing is copied.
  const pending = !status || status === "SUBMITTED"
    ? await db.prescription.findMany({ where: { status: "PENDING" }, include: { user: { select: { name: true, phone: true } } }, orderBy: { id: "desc" }, take: 100 })
    : [];
  const files = await db.file.findMany({ where: { id: { in: pending.map((p) => p.fileId) } }, select: { id: true, mime: true } });
  const uploads = pending.map((p) => ({ id: p.id, createdAt: p.createdAt, fileId: p.fileId, mime: files.find((f) => f.id === p.fileId)?.mime ?? "", name: p.user.name, phone: p.user.phone }));
  return { ...data, uploads, canReview: !!(await pharmacist(c).catch(() => null)) };
});
route("GET", "/admin/rx/products", "prescriptions", (c) => rxProducts((c.query.get("q") ?? "").slice(0, 80)));
route("GET", "/admin/rx/pharmacists", "owner", async () => {
  const [users, profiles] = await Promise.all([
    db.user.findMany({ where: { role: "PHARMACIST", active: true }, select: { id: true, name: true, email: true }, orderBy: { id: "asc" } }),
    db.pharmacistProfile.findMany(),
  ]);
  return users.map((u) => ({ ...u, profile: profiles.find((p) => p.userId === u.id) ?? null }));
});
route("PUT", "/admin/rx/pharmacists/:id", "owner", async (c) => {
  const userId = parse(id, c.params.id);
  const v = parse(z.object({ regNo: required(60), council: required(120), checked: z.literal(true, { message: "Confirm that you checked the registration" }) }), await c.json());
  if (!(await db.user.findFirst({ where: { id: userId, role: "PHARMACIST", active: true } }))) fail(404, "Pharmacist login not found");
  const data = { regNo: v.regNo.toUpperCase(), council: v.council, verifiedById: c.user.id, verifiedAt: new Date() };
  await db.pharmacistProfile.upsert({ where: { userId }, create: { userId, ...data }, update: data });
  await log(c, "PHARMACIST_VERIFIED", `${userId} ${data.regNo}`);
});
route("DELETE", "/admin/rx/pharmacists/:id", "owner", async (c) => {
  const userId = parse(id, c.params.id);
  await db.pharmacistProfile.deleteMany({ where: { userId } });
  await log(c, "PHARMACIST_UNVERIFIED", String(userId));
});
route("GET", "/admin/rx/:id", "prescriptions", async (c) => {
  const requestId = parse(id, c.params.id);
  const r = await view(requestId);
  const hashes = (await db.rxRequestFile.findMany({ where: { requestId } })).map((f) => f.sha256);
  const reused = await db.rxRequestFile.findMany({ where: { sha256: { in: hashes }, requestId: { not: requestId } }, select: { requestId: true }, distinct: ["requestId"] });
  const customer = await db.user.findUnique({ where: { id: r.userId }, select: { name: true, phone: true } });
  await log(c, "RX_VIEWED", requestCode(requestId));
  return { ...r, customer, reused: reused.map((x) => requestCode(x.requestId)), canReview: !!(await pharmacist(c).catch(() => null)) };
});
route("POST", "/admin/rx/:id/start", "prescriptions", async (c) => {
  await pharmacist(c);
  const requestId = parse(id, c.params.id);
  await db.$transaction(async (tx) => {
    const r = await move(tx, requestId, ["SUBMITTED", "CHANGES_REQUESTED"], { status: "UNDER_REVIEW" });
    await notify(tx, r.userId, `Prescription ${requestCode(r.id)} is under review`, "Our pharmacist has started checking it.");
  });
  await log(c, "RX_REVIEW_STARTED", requestCode(requestId));
});
route("POST", "/admin/rx/:id/message", "prescriptions", async (c) => {
  await pharmacist(c);
  const requestId = parse(id, c.params.id);
  const v = parse(message.extend({ clarify: z.boolean().default(false) }), await c.json());
  await db.$transaction(async (tx) => {
    const r = await move(tx, requestId, OPEN, v.clarify ? { status: "CLARIFICATION" } : { updatedAt: new Date() });
    await tx.rxMessage.create({ data: { requestId, fromPharmacy: true, text: v.text } });
    await notify(tx, r.userId, v.clarify ? `Clarification needed for ${requestCode(r.id)}` : `Pharmacist message on ${requestCode(r.id)}`, v.text);
  });
  await log(c, v.clarify ? "RX_CLARIFICATION" : "RX_MESSAGE", requestCode(requestId));
});
route("POST", "/admin/rx/:id/reject", "prescriptions", async (c) => {
  await pharmacist(c);
  const requestId = parse(id, c.params.id);
  const v = parse(z.object({ reason: required(300) }), await c.json());
  await db.$transaction(async (tx) => {
    const r = await move(tx, requestId, OPEN, { status: "REJECTED", reason: v.reason });
    await notify(tx, r.userId, `Prescription ${requestCode(r.id)} rejected`, v.reason);
  });
  await log(c, "RX_REJECTED", requestCode(requestId));
});

const approval = z.object({
  lines: z.array(z.object({
    productId: id, quantity: z.coerce.number().int().min(1).max(1000), price: paise,
    strength: required(60), form: required(60),
    schedule: z.enum(SCHEDULES, { message: "Choose the drug schedule for every medicine" }),
  })).min(1, "Add at least one medicine").max(30),
  prescription: z.object({ doctorName: required(100), doctorRegNo: required(60), date: z.iso.date("Enter the prescription date"), course: z.enum(["ACUTE", "CHRONIC"]) }),
  checks: z.object({
    genuine: z.literal(true, { message: "Confirm that you checked the prescription" }),
    noRestricted: z.literal(true, { message: "Confirm there are no Schedule H1, X or narcotic medicines" }),
    district: z.literal(true, { message: "Confirm the address is in the store's district" }),
  }),
  note: text(500).default(""),
});
route("POST", "/admin/rx/:id/approve", "prescriptions", async (c) => {
  const profile = await pharmacist(c);
  const requestId = parse(id, c.params.id);
  const v = parse(approval, await c.json());
  checkPrescriptionAge(v.prescription);
  if (new Set(v.lines.map((l) => l.productId)).size !== v.lines.length) fail(400, "Add each medicine only once");
  const products = await db.product.findMany({ where: { id: { in: v.lines.map((l) => l.productId) } } });
  const stock = await stockFor(products.map((p) => p.id));
  const lines: QuoteLine[] = v.lines.map((l) => {
    const p = products.find((x) => x.id === l.productId);
    if (!p || !p.active || !p.onlineSale) return fail(409, `${p?.name ?? "A medicine"} is not available for online sale`);
    if (l.schedule !== "NONE" && l.schedule !== "H") fail(409, `${p.name}: Schedule H1, X and narcotic medicines cannot be approved for home delivery`);
    if (l.price > p.mrp) fail(400, `${p.name}: price cannot be above the MRP`);
    if ((stock.get(p.id) ?? 0) < l.quantity) fail(409, `${p.name}: only ${stock.get(p.id) ?? 0} in stock`);
    return { ...l, name: p.name, brand: p.brand, composition: p.composition, packSize: p.packSize, mrp: p.mrp, gstRate: p.gstRate, hsn: p.hsn };
  });
  const quote: Quote = {
    lines, prescription: v.prescription, note: v.note,
    reviewer: { userId: c.user.id, name: c.user.name, regNo: profile.regNo, council: profile.council, at: new Date().toISOString() },
  };
  await db.$transaction(async (tx) => {
    const r = await move(tx, requestId, ["SUBMITTED", "UNDER_REVIEW", "CHANGES_REQUESTED"], { status: "QUOTED", quote, reason: "" });
    const total = (await bill(lines)).total;
    await notify(tx, r.userId, `Prescription ${requestCode(r.id)} approved`, `Your quotation is ready. Final amount ₹${(total / 100).toFixed(2)}.`);
    await notify(tx, r.userId, "Please confirm your order", READY_MESSAGE);
  });
  await log(c, "RX_APPROVED", `${requestCode(requestId)} reg ${profile.regNo}`);
});
