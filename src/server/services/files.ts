import { db, type Tx } from "../db";
import { fail } from "../http";

const MB = 1024 * 1024;

/** Detects the type from the file's bytes; the name and browser-supplied type are not trusted. */
export function sniff(b: Uint8Array) {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (Buffer.from(b.subarray(0, 4)).toString() === "RIFF" && Buffer.from(b.subarray(8, 12)).toString() === "WEBP") return "image/webp";
  if (Buffer.from(b.subarray(0, 5)).toString() === "%PDF-") return "application/pdf";
  return null;
}

export async function saveFile(name: string, data: Uint8Array, opts: { pdf?: boolean; isPrivate?: boolean; ownerId?: number }, tx: Tx = db) {
  if (data.length > 4 * MB) fail(413, `${name}: files must be 4 MB or smaller`);
  const mime = sniff(data);
  if (!mime || (mime === "application/pdf" && !opts.pdf)) fail(400, `${name}: only JPG, PNG, WEBP${opts.pdf ? " or PDF" : ""} files are allowed`);
  return tx.file.create({
    data: { name: name.slice(0, 200), mime: mime!, size: data.length, data: new Uint8Array(data), isPrivate: !!opts.isPrivate, ownerId: opts.ownerId },
    select: { id: true },
  });
}

export async function uploaded(form: FormData, field: string) {
  const files = form.getAll(field).filter((f): f is File => typeof f !== "string" && f.size > 0);
  if (!files.length) fail(400, "Choose a file");
  if (files.length > 10) fail(400, "Upload at most 10 files at a time");
  return Promise.all(files.map(async (f) => ({ name: f.name, data: new Uint8Array(await f.arrayBuffer()) })));
}
