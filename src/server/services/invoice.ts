import PDFDocument from "pdfkit";
import { db } from "../db";
import { fail } from "../http";
import { getSettings } from "./settings";

const rs = (p: number) => (p / 100).toFixed(2);

export async function invoicePdf(orderId: number) {
  const o = await db.order.findUnique({ where: { id: orderId }, include: { items: true, invoice: true, user: true } });
  if (!o?.invoice) return fail(404, "The invoice is created once the order is confirmed");
  const s = await getSettings();
  const a = o.address as Record<string, string>;
  const doc = new PDFDocument({ size: "A4", margin: 40 });
  const chunks: Buffer[] = [];
  doc.on("data", (c) => chunks.push(c));
  const done = new Promise<Buffer>((r) => doc.on("end", () => r(Buffer.concat(chunks))));

  doc.fontSize(18).text(s.storeName).fontSize(9);
  doc.text([s.address, s.phone && `Phone: ${s.phone}`, s.gstin && `GSTIN: ${s.gstin}`, s.drugLicence && `Drug Licence: ${s.drugLicence}`,
    s.pharmacistName && `Pharmacist: ${s.pharmacistName} ${s.pharmacistRegNo}`].filter(Boolean).join("\n"));
  doc.moveDown().fontSize(13).text(`Tax Invoice INV-${String(o.invoice.id).padStart(6, "0")}`).fontSize(9);
  doc.text(`Order #${o.id}   Date: ${o.invoice.createdAt.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })}`);
  doc.text(`Bill to: ${a.name}, ${a.phone}\n${[a.line1, a.line2, a.city, a.state, a.pincode].filter(Boolean).join(", ")}`);
  doc.moveDown();

  const x = [40, 260, 300, 355, 410, 455, 505];
  const line = (cells: string[]) => {
    if (doc.y > 760) doc.addPage();
    const y = doc.y;
    let bottom = y;
    cells.forEach((c, i) => { doc.text(c, x[i], y, { width: (x[i + 1] ?? 555) - x[i] - 4 }); bottom = Math.max(bottom, doc.y); });
    doc.y = bottom + 4;
  };
  line(["Item / batch / expiry", "Qty", "MRP", "Rate", "GST%", "HSN", "Amount"]);
  let tax = 0;
  for (const i of o.items) {
    const batches = (i.allocations as { batchNo: string; expiry: string; qty: number }[]).map((b) => `${b.batchNo} (${b.expiry}) x${b.qty}`).join("; ");
    line([`${i.name}\n${batches}`, String(i.quantity), rs(i.mrp), rs(i.price), String(i.gstRate), i.hsn, rs(i.price * i.quantity)]);
    const net = i.price * i.quantity * (o.subtotal ? 1 - o.discount / o.subtotal : 1); // GST is charged on the discounted value
    tax += net - net / (1 + i.gstRate / 100);
  }
  doc.moveDown();
  const totals: [string, string][] = [["Subtotal", rs(o.subtotal)], ["Discount", `-${rs(o.discount)}`], ["Delivery", rs(o.deliveryFee)],
    ["Total (Rs.)", rs(o.total)], ["Includes CGST", rs(tax / 2)], ["Includes SGST", rs(tax / 2)]];
  for (const [k, v] of totals) doc.text(`${k}: ${v}`, 40, doc.y, { width: 515, align: "right" });
  doc.moveDown().text(`Payment: ${o.paymentMethod} (${o.paymentStatus})   Order status: ${o.status}`, 40);
  doc.end();
  return new Response(new Uint8Array(await done), {
    headers: { "content-type": "application/pdf", "content-disposition": `attachment; filename="invoice-${o.id}.pdf"` },
  });
}
