"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { Customer } from "@/components/account";
import { DeliveryOption, useLocalDelivery } from "@/components/local-delivery";
import { Bill, FileInput, rxStage, STEPS, withFiles } from "@/components/rx";
import { api, Button, date, money, State, Title, useAction, useLoad } from "@/components/ui";

function Confirm({ r, reload }: { r: any; reload: () => void }) {
  const store = useLoad("/store").data;
  const addresses = useLoad("/addresses");
  const [pay, setPay] = useState("");
  // The delivery check needs a saved address with the same PIN code as the one on this request.
  const local = useLocalDelivery(addresses.data?.find((a: any) => a.pincode === r.address.pincode)?.id);
  const method = pay || (store?.codEnabled ? "COD" : "UPI");
  const [changes, setChanges] = useState("");
  const { busy, run } = useAction();
  return (
    <>
      <DeliveryOption local={local} />
      <section className="card">
        <h2 className="mb-2 font-semibold">Payment</h2>
        {store?.codEnabled && <label className="mr-4"><input type="radio" className="!w-auto" name="pay" checked={method === "COD"} onChange={() => setPay("COD")} /> Cash on delivery</label>}
        {store?.upiEnabled && <label><input type="radio" className="!w-auto" name="pay" checked={method === "UPI"} onChange={() => setPay("UPI")} /> UPI QR</label>}
      </section>
      <section className="card space-y-3">
        <Button className="btn w-full" disabled={local.checking} done="Order confirmed" onClick={async () => {
          await api(`/rx/${r.id}/confirm`, "POST", { paymentMethod: method, expectedTotal: r.quote.total, ...local.order });
          reload();
        }}>Confirm Order</Button>
        <form className="flex flex-wrap gap-2" onSubmit={async (e) => { e.preventDefault(); if (await run(() => api(`/rx/${r.id}/changes`, "POST", { text: changes }), "Sent to the pharmacist")) { setChanges(""); reload(); } }}>
          <label className="w-full text-sm">What should change?<input value={changes} onChange={(e) => setChanges(e.target.value)} required maxLength={900} /></label>
          <button className="btn-alt" disabled={busy}>Request Changes</button>
          <a className="btn-alt" href="#contact">Contact Pharmacist</a>
        </form>
      </section>
    </>
  );
}

function Request() {
  const { id } = useParams();
  const load = useLoad(`/rx/${id}`);
  const { busy, run } = useAction();
  return (
    <State load={load}>{(r) => {
      const done = r.status === "ORDERED" ? STEPS.indexOf(rxStage(r.status, r.order?.status)) : ({ SUBMITTED: 0, UNDER_REVIEW: 1, CHANGES_REQUESTED: 1, CLARIFICATION: 1, QUOTED: 3 } as Record<string, number>)[r.status] ?? 0;
      const open = !["ORDERED", "REJECTED"].includes(r.status);
      return (
        <div className="space-y-4">
          <section className="card">
            <p className="flex flex-wrap justify-between gap-2"><b>{r.code}</b><span className="text-sm text-slate-500">{date(r.createdAt)}</span></p>
            <p className="mt-1 font-semibold text-blue-800" data-testid="rx-status">{rxStage(r.status, r.order?.status)}</p>
            {r.status !== "REJECTED" && r.order?.status !== "CANCELLED" && <ol className="mt-2 grid gap-1 text-sm sm:grid-cols-2">{STEPS.map((s, i) => <li key={s} className={i <= done ? "font-medium text-emerald-700" : "text-slate-400"}>{i <= done ? "✓" : "○"} {s}</li>)}</ol>}
            {r.status === "REJECTED" && <p className="mt-2 text-sm text-red-600">Reason: {r.reason}</p>}
            <p className="mt-2 text-sm">Patient: {r.patientName}, {r.mobile}<br />Deliver to: {[r.address.name, r.address.line1, r.address.line2, r.address.city, r.address.pincode].filter(Boolean).join(", ")}</p>
            <p className="mt-1 text-sm">Your files: {r.files.map((f: any, i: number) => <a key={f.id} className="mr-2 text-blue-700" href={`/api/files/${f.id}`} target="_blank">Page {i + 1}</a>)}</p>
          </section>
          {r.quote && (
            <section className="card space-y-2">
              <h2 className="font-semibold">Medicines and bill</h2>
              <Bill quote={r.quote} />
              <p className="text-xs text-slate-500">Checked by {r.quote.reviewer.name}, registered pharmacist, Reg. No. {r.quote.reviewer.regNo}.</p>
              {r.quote.note && <p className="text-sm">Pharmacist note: {r.quote.note}</p>}
            </section>
          )}
          {r.status === "QUOTED" && <Confirm r={r} reload={load.reload} />}
          {r.order && (
            <section className="card flex flex-wrap items-center gap-2">
              <span className="text-sm">Order #{r.order.id} · {money(r.order.total)} · {r.order.paymentMethod} ({r.order.paymentStatus.toLowerCase().replaceAll("_", " ")})</span>
              <Link className="btn-alt" href={`/orders/${r.order.id}`}>{r.order.paymentMethod === "UPI" && r.order.paymentStatus === "UNPAID" ? "Pay by UPI" : "Track order"}</Link>
              {r.order.invoice && <a className="btn" href={`/api/orders/${r.order.id}/invoice`}>Download Invoice</a>}
            </section>
          )}
          <section className="card space-y-2" id="contact">
            <h2 className="font-semibold">Messages with the pharmacist</h2>
            {r.contactPhone && <a className="btn-alt" href={`tel:${r.contactPhone}`}>Call {r.contactPhone}</a>}
            {r.messages.map((m: any) => <p key={m.id} className={`rounded-lg p-2 text-sm ${m.fromPharmacy ? "bg-blue-50" : "bg-slate-100"}`}><b>{m.fromPharmacy ? "Pharmacist" : "You"}:</b> {m.text}</p>)}
            {!r.messages.length && <p className="text-sm text-slate-500">No messages yet.</p>}
            {open && (
              <form className="space-y-2" onSubmit={async (e) => {
                e.preventDefault();
                const form = e.currentTarget;
                if (await run(async () => api(`/rx/${r.id}/reply`, "POST", await withFiles(form)), "Message sent")) { form.reset(); load.reload(); }
              }}>
                <label className="block text-sm">Your message<textarea name="text" rows={2} required maxLength={1000} /></label>
                <details><summary className="cursor-pointer text-sm text-blue-700">Attach another page</summary><FileInput /><p className="text-xs text-slate-500">A new page is reviewed again before you can confirm.</p></details>
                <button className="btn-alt" disabled={busy}>Send message</button>
              </form>
            )}
          </section>
        </div>
      );
    }}</State>
  );
}
export default function Page() { return <><Title>Prescription Request</Title><Customer><Request /></Customer></>; }
