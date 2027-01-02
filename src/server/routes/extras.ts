// Pack sizes, related products, PIN code check and the WhatsApp button.
import { z } from "zod";
import { db } from "../db";
import { fail, id, paise, parse, required, text } from "../http";
import { route } from "../router";
import { defaultBranch, receiveStock, stockFor, today } from "../services/inventory";
import { sizeName, syncSizes } from "../services/sizes";
import { getSettings } from "../services/settings";
import { getWhatsApp, saveWhatsApp, whatsAppSchema } from "../services/whatsapp";
import { checkLocal, getLocalSettings, parseAreas } from "../services/local-delivery";
import { withStock } from "./shop";
import { log } from "./log";

const images = { orderBy: { position: "asc" as const } };

/* Pack sizes */
const size = z.object({
  size: required(60), mrp: paise.positive(), price: paise.positive(), active: z.boolean().default(true),
  quantity: z.coerce.number().int().min(0).max(100000).default(0), // stock to add now
  batchNo: text(60).default(""), expiry: z.union([z.literal(""), z.iso.date("Enter the expiry date")]).default(""),
}).refine((v) => v.price <= v.mrp, { message: "Selling price cannot be more than MRP", path: ["price"] })
  .refine((v) => !v.quantity || (v.batchNo && v.expiry), { message: "Give the batch number and expiry date for the new stock", path: ["batchNo"] })
  .refine((v) => !v.quantity || new Date(v.expiry) > today(), { message: "This batch has already expired", path: ["expiry"] });
type Size = z.infer<typeof size>;

async function checkSize(parentId: number, value: string, self?: number) {
  const family = await db.product.findMany({ where: { OR: [{ id: parentId }, { parentId }] }, select: { id: true, packSize: true } });
  if (family.some((p) => p.id !== self && p.packSize.toLowerCase() === value.toLowerCase())) fail(409, `This product already has the size ${value}`);
}

async function addStock(productId: number, v: Size, userId: number) {
  if (!v.quantity) return;
  const branch = await defaultBranch();
  await db.$transaction((tx) => receiveStock(tx, { productId, branchId: branch.id, batchNo: v.batchNo, expiry: new Date(v.expiry), quantity: v.quantity, costPrice: 0 }, "PURCHASE", "pack size", userId));
}

route("GET", "/admin/products/:id/sizes", "catalog", async (c) =>
  withStock(await db.product.findMany({ where: { parentId: parse(id, c.params.id) }, include: { images }, orderBy: { id: "asc" } })));

route("POST", "/admin/products/:id/sizes", "catalog", async (c) => {
  const parent = await db.product.findUniqueOrThrow({ where: { id: parse(id, c.params.id) } });
  if (parent.parentId) fail(400, "Add sizes on the main product");
  if (!parent.packSize) fail(400, "First fill in Pack size on the main product (for example 100 ml) and save it");
  const v = parse(size, await c.json());
  await checkSize(parent.id, v.size);
  const count = await db.product.count({ where: { parentId: parent.id } });
  let sku = "";
  for (let n = count + 2; !sku || (await db.product.count({ where: { sku } })); n++) sku = `${parent.sku}-S${n}`;
  const made = await db.$transaction(async (tx) => {
    const made = await tx.product.create({ data: { sku, name: sizeName(parent.name, v.size), packSize: v.size, mrp: v.mrp, price: v.price, active: v.active && parent.active, parentId: parent.id, lowStockAt: parent.lowStockAt } });
    await syncSizes(tx, parent.id);
    return made;
  });
  await addStock(made.id, v, c.user.id);
  await log(c, "PRODUCT_CREATE", sku);
  return made;
});

route("PUT", "/admin/sizes/:id", "catalog", async (c) => {
  const old = await db.product.findUniqueOrThrow({ where: { id: parse(id, c.params.id) }, include: { parent: true } });
  if (!old.parent) return fail(404, "Pack size not found");
  const v = parse(size, await c.json());
  await checkSize(old.parent.id, v.size, old.id);
  await addStock(old.id, v, c.user.id);
  const saved = await db.product.update({ where: { id: old.id }, data: { packSize: v.size, name: sizeName(old.parent.name, v.size), mrp: v.mrp, price: v.price, active: v.active && old.parent.active } });
  await log(c, "PRODUCT_UPDATE", saved.sku);
  return saved;
});

/* Related products */
route("GET", "/admin/products/:id/related", "catalog", async (c) => {
  const p = await db.product.findUniqueOrThrow({ where: { id: parse(id, c.params.id) } });
  return db.product.findMany({ where: { id: { in: p.relatedIds ?? [] } }, select: { id: true, name: true, active: true }, orderBy: { name: "asc" } });
});
route("PUT", "/admin/products/:id/related", "catalog", async (c) => {
  const pid = parse(id, c.params.id);
  const v = parse(z.object({ relatedIds: z.array(id).max(24) }), await c.json());
  await db.product.update({ where: { id: pid }, data: { relatedIds: [...new Set(v.relatedIds)].filter((x) => x !== pid) } });
});

/**
 * The owner's picks first, then other products of the same category. Automatic suggestions never
 * include prescription medicines, and nothing here is offered as a substitute.
 */
route("GET", "/products/:id/related", "public", async (c) => {
  const found = await db.product.findFirst({ where: { id: parse(id, c.params.id), active: true }, include: { parent: true } });
  if (!found) return fail(404, "Product not found");
  const p = found.parent ?? found;
  const branch = await defaultBranch();
  const stocked = { some: { quantity: { gt: 0 }, expiry: { gt: today() }, branchId: branch.id } };
  const base = { active: true, onlineSale: true, parentId: null, batches: stocked };
  const picked = await db.product.findMany({ where: { ...base, id: { in: (p.relatedIds ?? []).filter((x) => x !== p.id) } }, include: { images }, orderBy: { name: "asc" } });
  const same = p.categoryId
    ? await db.product.findMany({ where: { ...base, categoryId: p.categoryId, requiresRx: false, id: { notIn: [p.id, ...picked.map((x) => x.id)] } }, include: { images }, orderBy: { name: "asc" }, take: 24 })
    : [];
  return withStock([...picked, ...same].slice(0, 24));
});

/* PIN code check. It answers from the owner's delivery settings only and never guesses. */
route("GET", "/delivery-check", "public", async (c) => {
  const pincode = (c.query.get("pincode") ?? "").trim();
  if (!/^\d{6}$/.test(pincode)) fail(400, "Enter a 6-digit PIN code");
  const s = await getSettings();
  const pins = s.deliveryPincodes.split(/[\s,]+/).filter(Boolean);
  const local = await checkLocal(pincode, undefined, s.deliveryPincodes);
  const localSettings = await getLocalSettings();
  const inLocalArea = localSettings.enabled && parseAreas(localSettings.areas).has(pincode);
  const charges = { deliveryFee: s.deliveryFee, freeDeliveryAbove: s.freeDeliveryAbove };
  const estimate = local.available ? { minMinutes: local.minMinutes, maxMinutes: local.maxMinutes } : undefined;
  if (pins.includes(pincode) || local.available) return { status: "AVAILABLE", ...charges, estimate, localOnly: !!pins.length && !pins.includes(pincode) };
  if (inLocalArea) return { status: "UNKNOWN", message: local.available ? "" : local.reason };
  if (pins.length) return { status: "NOT_AVAILABLE" };
  return { status: "UNKNOWN", message: "Delivery areas have not been published yet. Please ask the store." };
});

/* WhatsApp */
route("GET", "/whatsapp", "public", () => getWhatsApp());
route("PUT", "/admin/whatsapp", "owner", async (c) => {
  await saveWhatsApp(parse(whatsAppSchema, await c.json()));
  await log(c, "SETTINGS_UPDATE", "whatsapp");
});
