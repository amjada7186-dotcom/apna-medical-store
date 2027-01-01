"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ADDRESS_FIELDS } from "./account";
import { api, date, Form, label, money, State, Table, useAction, useLoad } from "./ui";

export const STEPS = ["Prescription Submitted", "Under Pharmacist Review", "Approved", "Waiting for Customer Confirmation", "Order Confirmed", "Packed", "Out for Delivery", "Delivered"];

/** One plain status line for a request, following the order once there is one. */
export function rxStage(status: string, orderStatus?: string | null) {
  if (status === "ORDERED") return ({ PENDING: "Order placed, awaiting payment verification", CONFIRMED: "Order Confirmed", PROCESSING: "Order Confirmed", PACKED: "Packed", OUT_FOR_DELIVERY: "Out for Delivery", DELIVERED: "Delivered" } as Record<string, string>)[orderStatus ?? ""] ?? label(orderStatus ?? "Order Confirmed");
  return ({ SUBMITTED: STEPS[0], UNDER_REVIEW: STEPS[1], CHANGES_REQUESTED: "Changes requested, under pharmacist review", CLARIFICATION: "Clarification Required", QUOTED: "Approved, waiting for your confirmation", REJECTED: "Rejected" } as Record<string, string>)[status] ?? label(status);
}

/** Large phone photos are reduced in the browser so that pages fit the upload limit and stay readable. */
async function shrink(file: File) {
  if (!file.type.startsWith("image/") || file.size < 1_200_000) return file;
  const img = await createImageBitmap(file).catch(() => null);
  if (!img) return file;
  const scale = Math.min(1, 2200 / Math.max(img.width, img.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.width * scale); canvas.height = Math.round(img.height * scale);
  canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85));
  return blob && blob.size < file.size ? new File([blob], file.name.replace(/\.\w+$/, ".jpg"), { type: "image/jpeg" }) : file;
}
export async function withFiles(form: HTMLFormElement) {
  const data = new FormData(form);
  const files = await Promise.all(data.getAll("files").filter((f): f is File => typeof f !== "string" && f.size > 0).map(shrink));
  data.delete("files");
  for (const f of files) data.append("files", f);
  if (files.reduce((s, f) => s + f.size, 0) > 4 * 1024 * 1024) throw new Error("The files are too large together. The limit is 4 MB.");
  return data;
}
export const FileInput = ({ required }: { required?: boolean }) => (
  <label className="block text-sm font-medium">Prescription pages (JPG, PNG or PDF, 4 MB in total)
    <input type="file" name="files" accept="image/jpeg,image/png,application/pdf" multiple required={required} />
  </label>
);

export function Bill({ quote }: { quote: any }) {
  return (
    <div className="space-y-3">
      <ul className="divide-y divide-slate-200" aria-label="Medicine price details">
        {quote.lines.map((l: any) => (
          <li key={l.productId} className="py-2 text-sm">
            <p className="flex justify-between gap-3 font-semibold"><span>{l.name}</span><span>{money(l.total)}</span></p>
            <p className="text-slate-600">{[l.brand, l.composition].filter(Boolean).join(" / ")}{(l.brand || l.composition) && " · "}{l.strength}, {l.form}</p>
            <p className="text-slate-600">Quantity {l.quantity} × {money(l.price)} per unit · MRP {money(l.mrp)}</p>
            <p className="text-slate-600">Discount {money(l.discount)} · GST {l.gstRate}% included: {money(l.gst)}</p>
          </li>
        ))}
      </ul>
      <dl className="ml-auto max-w-xs space-y-1 text-sm">
        {[["Total medicine amount (MRP)", money(quote.mrpTotal)], ["Total discount", `−${money(quote.discount)}`], ["Medicines payable", money(quote.subtotal)], ["GST included in this", money(quote.gst)], ["Delivery charges", money(quote.deliveryFee)]].map(([k, v]) => <div key={k} className="flex justify-between gap-3"><dt>{k}</dt><dd>{v}</dd></div>)}
        <div className="flex justify-between gap-3 border-t pt-1 text-lg font-bold"><dt>Grand total</dt><dd data-testid="grand-total">{money(quote.total)}</dd></div>
      </dl>
    </div>
  );
}

/** The entry on the existing Upload Prescription page. The form opens only when asked for. */
export function RxEntry() {
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState<{ id: number; code: string }>();
  const [address, setAddress] = useState<number>();
  // Open by default, so that an upload goes to the pharmacist queue. Checkout visitors came for the form below.
  useEffect(() => { if (new URLSearchParams(window.location.search).get("for") !== "checkout") setOpen(true); }, []);
  const addresses = useLoad(open ? "/addresses" : null);
  const { busy, run } = useAction();
  return (
    <section className="card mb-4 border-blue-200 bg-blue-50">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn" aria-expanded={open} onClick={() => { setOpen(!open); setSent(undefined); }}>अपना पर्चा अपलोड करें</button>
        <p className="text-sm">डॉक्टर का पर्चा फार्मासिस्ट को भेजें और दवाइयाँ पाएं घर बैठे।</p>
      </div>
      {sent && <p role="alert" className="mt-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">Prescription submitted. Your Prescription Request ID is <b data-testid="rx-code">{sent.code}</b>. <Link className="underline" href={`/prescription-requests/${sent.id}`}>Track this request</Link></p>}
      {open && !sent && (
        <div className="mt-3 space-y-3 rounded-lg bg-white p-3">
          <div>
            <h2 className="mb-1 text-sm font-semibold">Delivery address</h2>
            {addresses.data?.map((a: any) => <label key={a.id} className="mb-1 flex gap-2 text-sm"><input type="radio" className="!w-auto" name="rx-address" checked={address === a.id} onChange={() => setAddress(a.id)} />{a.name}, {a.line1}, {a.city} {a.pincode}</label>)}
            <details open={addresses.data?.length === 0}><summary className="cursor-pointer text-sm text-blue-700">Add a new address</summary>
              <Form fields={ADDRESS_FIELDS} reset submit="Save address" onSubmit={async (v) => { const a = await api("/addresses", "POST", v); await addresses.reload(); setAddress(a.id); }} />
            </details>
          </div>
          <form className="grid gap-3 sm:grid-cols-2" onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget;
            await run(async () => {
              if (!address) throw new Error("Choose a delivery address");
              const data = await withFiles(form);
              data.set("addressId", String(address));
              setSent(await api("/rx", "POST", data)); setOpen(false);
            });
          }}>
            <label className="text-sm font-medium">Patient name<input name="patientName" required maxLength={80} /></label>
            <label className="text-sm font-medium">Mobile number<input name="mobile" type="tel" required pattern="[6-9][0-9]{9}" title="10-digit mobile number" /></label>
            <div className="sm:col-span-2"><FileInput required /></div>
            <label className="text-sm font-medium sm:col-span-2">Instructions or notes (optional)<textarea name="notes" rows={2} maxLength={1000} /></label>
            <button className="btn sm:col-span-2" disabled={busy}>{busy ? "Sending…" : "Submit prescription"}</button>
          </form>
        </div>
      )}
    </section>
  );
}

export function RxHistory() {
  const load = useLoad("/rx");
  return (
    <section className="mt-6" aria-label="Prescription History">
      <h2 className="mb-2 text-lg font-bold">Prescription History</h2>
      <State load={load}>{(d) => (
        <Table head={["Request ID", "Date", "Patient", "Status", ""]} empty="No prescription requests yet."
          rows={d.rows.map((r: any) => [r.code, date(r.createdAt), r.patientName, rxStage(r.status, r.orderStatus), <Link className="btn-alt whitespace-nowrap" href={`/prescription-requests/${r.id}`}>View</Link>])} />
      )}</State>
    </section>
  );
}
