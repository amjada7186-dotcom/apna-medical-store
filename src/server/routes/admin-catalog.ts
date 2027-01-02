import AdmZip from "adm-zip";
import { z } from "zod";
import { db, Prisma } from "../db";
import { fail, HttpError, id, page, paise, parse, required, text } from "../http";
import { route } from "../router";
import { saveFile, uploaded } from "../services/files";
import { defaultBranch, receiveStock, today } from "../services/inventory";
import { syncSizes } from "../services/sizes";
import { readSheet, sheetResponse } from "../services/sheets";
import { withStock } from "./shop";
import { log } from "./log";

const include = { category: true, images: { orderBy: { position: "asc" as const } } };
const bool = z.preprocess((v) => (typeof v === "string" ? (["yes", "true", "1"].includes(v.toLowerCase()) ? true : ["no", "false", "0", ""].includes(v.toLowerCase()) ? false : v) : v), z.boolean());

const product = z.object({
  sku: required(60), name: required(200),
  barcode: text(60).nullish().transform((v) => v || null),
  brand: text().default(""), composition: text(500).default(""), manufacturer: text().default(""), packSize: text(60).default(""),
  description: text(3000).default(""), categoryId: id.nullish().transform((v) => v ?? null), mrp: paise.positive(), price: paise.positive(),
  gstRate: z.coerce.number().int().min(0).max(40).default(12), hsn: text(20).default(""),
  requiresRx: bool.default(false), onlineSale: bool.default(true), active: bool.default(true),
  lowStockAt: z.coerce.number().int().min(0).default(10),
  offer: text(200).optional(), strength: text(100).optional(), // left as they are when not sent
}).refine((p) => p.price <= p.mrp, { message: "Selling price cannot be more than MRP", path: ["price"] });

route("GET", "/admin/products", "catalog", async (c) => {
  const q = c.query.get("q")?.trim();
  const where: Prisma.ProductWhereInput = q ? { OR: ["name", "sku", "barcode", "brand"].map((f) => ({ [f]: { contains: q, mode: "insensitive" } })) } : {};
  const [rows, total] = await Promise.all([db.product.findMany({ where, include, orderBy: { name: "asc" }, ...page(c.query) }), db.product.count({ where })]);
  return { rows: await withStock(rows), total, pageSize: 20 };
});
route("GET", "/admin/products/:id", "catalog", async (c) => db.product.findUniqueOrThrow({ where: { id: parse(id, c.params.id) }, include }));
route("POST", "/admin/products", "catalog", async (c) => {
  const p = await db.product.create({ data: parse(product, await c.json()) });
  await log(c, "PRODUCT_CREATE", p.sku);
  return p;
});
route("PUT", "/admin/products/:id", "catalog", async (c) => {
  const pid = parse(id, c.params.id);
  const data = parse(product, await c.json());
  const p = await db.$transaction(async (tx) => {
    const saved = await tx.product.update({ where: { id: pid }, data });
    const main = saved.parentId ?? pid;
    const others = await tx.product.findMany({ where: { OR: [{ id: main }, { parentId: main }], id: { not: pid } }, select: { packSize: true } });
    if (others.length && !saved.packSize) fail(409, "Fill in Pack size: this product has more than one size");
    if (others.some((o) => o.packSize.toLowerCase() === saved.packSize.toLowerCase())) fail(409, "Another pack size of this product already uses this size");
    await syncSizes(tx, saved.parentId ?? pid);
    return tx.product.findUniqueOrThrow({ where: { id: pid } });
  });
  await log(c, "PRODUCT_UPDATE", p.sku);
  return p;
});
// Products with history are hidden instead of erased, so old orders and stock records stay intact.
route("DELETE", "/admin/products/:id", "catalog", async (c) => {
  const pid = parse(id, c.params.id);
  // Removing a main product removes its pack sizes too.
  const ids = [pid, ...(await db.product.findMany({ where: { parentId: pid }, select: { id: true } })).map((p) => p.id)];
  const where = { productId: { in: ids } };
  const used = (await db.batch.count({ where })) + (await db.orderItem.count({ where }));
  await db.$transaction(async (tx) => {
    await tx.cartItem.deleteMany({ where });
    await tx.wishlistItem.deleteMany({ where });
    if (used) await tx.product.updateMany({ where: { id: { in: ids } }, data: { active: false } });
    else {
      const images = await tx.productImage.findMany({ where });
      await tx.product.deleteMany({ where: { id: { in: ids.slice(1) } } });
      await tx.product.delete({ where: { id: pid } });
      await tx.file.deleteMany({ where: { id: { in: images.map((i) => i.fileId) } } });
    }
  });
  await log(c, "PRODUCT_DELETE", String(pid));
  return { archived: used > 0 };
});

route("POST", "/admin/products/:id/images", "catalog", async (c) => {
  const productId = parse(id, c.params.id);
  await db.product.findUniqueOrThrow({ where: { id: productId } });
  const files = await uploaded(await c.form(), "files");
  await db.$transaction(async (tx) => {
    let position = (await tx.productImage.aggregate({ where: { productId }, _max: { position: true } }))._max.position ?? 0;
    for (const f of files) {
      const file = await saveFile(f.name, f.data, {}, tx);
      await tx.productImage.create({ data: { productId, fileId: file.id, position: ++position } });
    }
  });
  await log(c, "IMAGE_UPLOAD", `product ${productId}: ${files.length}`);
});
route("PUT", "/admin/images/:id", "catalog", async (c) => {
  const img = await db.productImage.findUniqueOrThrow({ where: { id: parse(id, c.params.id) } });
  const [f] = await uploaded(await c.form(), "files");
  await db.$transaction(async (tx) => {
    const file = await saveFile(f.name, f.data, {}, tx);
    await tx.productImage.update({ where: { id: img.id }, data: { fileId: file.id } });
    await tx.file.delete({ where: { id: img.fileId } });
  });
});
route("POST", "/admin/images/:id/primary", "catalog", async (c) => {
  const img = await db.productImage.findUniqueOrThrow({ where: { id: parse(id, c.params.id) } });
  const min = (await db.productImage.aggregate({ where: { productId: img.productId }, _min: { position: true } }))._min.position ?? 0;
  await db.productImage.update({ where: { id: img.id }, data: { position: min - 1 } });
});
route("DELETE", "/admin/images/:id", "catalog", async (c) => {
  const img = await db.productImage.delete({ where: { id: parse(id, c.params.id) } });
  await db.file.delete({ where: { id: img.fileId } });
});

/* ZIP of images named SKU.jpg, SKU_2.png ... */
route("POST", "/admin/images/zip", "catalog", async (c) => {
  const [f] = await uploaded(await c.form(), "file");
  if (f.data.length > 4 * 1024 * 1024) fail(413, "ZIP files must be 4 MB or smaller");
  let entries;
  try { entries = new AdmZip(Buffer.from(f.data)).getEntries().filter((e) => !e.isDirectory && !e.entryName.startsWith("__MACOSX")); }
  catch { return fail(400, "This ZIP file could not be read"); }
  if (entries.length > 200) fail(400, "A ZIP may hold at most 200 images");
  // Check declared sizes before unpacking (guards against ZIP bombs).
  if (entries.reduce((s, e) => s + e.header.size, 0) > 100 * 1024 * 1024) fail(413, "The unpacked images are too large");
  let added = 0;
  const skipped: string[] = [];
  for (const e of entries) {
    const base = e.entryName.split("/").pop()!.replace(/\.\w+$/, "");
    const p = (await db.product.findUnique({ where: { sku: base } })) ?? (await db.product.findUnique({ where: { sku: base.replace(/_\d+$/, "") } }));
    if (!p) { skipped.push(`${e.name}: no product with this SKU`); continue; }
    try {
      if (e.header.size > 4 * 1024 * 1024) fail(413, `${e.name}: larger than 4 MB`);
      await db.$transaction(async (tx) => {
        const file = await saveFile(e.name, e.getData(), {}, tx);
        const position = ((await tx.productImage.aggregate({ where: { productId: p.id }, _max: { position: true } }))._max.position ?? 0) + 1;
        await tx.productImage.create({ data: { productId: p.id, fileId: file.id, position } });
      });
      added++;
    } catch (err) {
      if (!(err instanceof HttpError)) throw err;
      skipped.push(err.message);
    }
  }
  await log(c, "IMAGE_ZIP", `${added} added`);
  return { added, skipped };
});

/* Spreadsheet import and export. Prices are in rupees in files. */
const COLUMNS = ["sku", "name", "barcode", "brand", "composition", "manufacturer", "packSize", "category", "mrp", "price", "gstRate", "hsn", "requiresRx", "onlineSale", "lowStockAt", "description"];
const BATCH_COLUMNS = ["batchNo", "expiry", "quantity", "costPrice"];

route("GET", "/admin/export/products", "catalog", async (c) => {
  const rows = c.query.get("template") ? [] : await db.product.findMany({ include: { category: true }, orderBy: { sku: "asc" } });
  return sheetResponse(c.query.get("template") ? "product-template" : "products", c.query.get("format"), [...COLUMNS, ...BATCH_COLUMNS],
    rows.map((p) => ({ ...p, category: p.category?.name, mrp: p.mrp / 100, price: p.price / 100, requiresRx: p.requiresRx ? "yes" : "no", onlineSale: p.onlineSale ? "yes" : "no" })));
});

const rupees = (v: string, label: string) => {
  const n = Number(v);
  return v !== "" && Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : fail(400, `${label}: enter a number`);
};

/** All rows are applied together, or none. `dryRun=true` validates without saving. */
route("POST", "/admin/import/products", "catalog", async (c) => {
  const form = await c.form();
  const [f] = await uploaded(form, "file");
  const rows = await readSheet(f.name, f.data);
  const dryRun = form.get("dryRun") === "true";
  const errors: string[] = [];
  let created = 0, updated = 0;
  const branch = await defaultBranch();
  const DRY = new Error("dry-run");
  try {
    await db.$transaction(async (tx) => {
      for (const [i, r] of rows.entries()) {
        try {
          const old = r.sku ? await tx.product.findUnique({ where: { sku: r.sku } }) : null;
          // Blank cells keep the current value when updating.
          const given = Object.fromEntries(COLUMNS.filter((k) => k !== "category" && r[k] !== undefined && r[k] !== "").map((k) => [k, r[k] as unknown]));
          if (given.mrp !== undefined) given.mrp = rupees(r.mrp, "mrp");
          if (given.price !== undefined) given.price = rupees(r.price, "price");
          if (r.category) given.categoryId = (await tx.category.upsert({ where: { name: r.category }, create: { name: r.category }, update: {} })).id;
          const data = parse(product, { ...old, ...given });
          const hasBatch = BATCH_COLUMNS.slice(0, 3).some((k) => r[k]);
          let batch = null;
          if (hasBatch) {
            batch = parse(z.object({ batchNo: required(60), expiry: z.iso.date("Use YYYY-MM-DD"), quantity: z.coerce.number().int().positive() }), r);
            if (new Date(batch.expiry) <= today()) fail(400, "expiry: this batch has already expired");
          }
          const saved = old ? await tx.product.update({ where: { id: old.id }, data }) : await tx.product.create({ data });
          old ? updated++ : created++;
          await syncSizes(tx, saved.parentId ?? saved.id);
          if (batch) await receiveStock(tx, { productId: saved.id, branchId: branch.id, batchNo: batch.batchNo, expiry: new Date(batch.expiry), quantity: batch.quantity, costPrice: r.costPrice ? rupees(r.costPrice, "costPrice") : 0 }, "IMPORT", f.name, c.user.id);
        } catch (e) {
          if (e instanceof HttpError) errors.push(`Row ${i + 2}: ${e.message}`);
          else if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") { errors.push(`Row ${i + 2}: duplicate barcode or SKU`); break; } // the transaction is aborted
          else throw e;
        }
      }
      if (dryRun || errors.length) throw DRY;
    }, { timeout: 120_000 });
  } catch (e) {
    if (e !== DRY) throw e;
  }
  const saved = !dryRun && !errors.length;
  if (saved) await log(c, "PRODUCT_IMPORT", `${created} created, ${updated} updated`);
  return { saved, dryRun, created, updated, errors: errors.slice(0, 50) };
});

route("GET", "/admin/barcode/:code", "inventory", async (c) => {
  const p = await db.product.findFirst({ where: { OR: [{ barcode: c.params.code }, { sku: c.params.code }] }, include: { ...include, batches: { orderBy: { expiry: "asc" } } } });
  return p ?? fail(404, "No product has this barcode");
});
