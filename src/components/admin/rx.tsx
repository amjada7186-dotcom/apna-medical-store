"use client";
import { useState } from "react";
import { Bill, rxStage } from "../rx";
import { api, Button, date, Form, money, Pager, State, Table, Title, useAction, useApp, useLoad } from "../ui";
import { Filter } from "./list";

type Line = { productId: number; name: string; mrp: number; stock: number; quantity: string; price: string; strength: string; form: string; schedule: string };
const SCHEDULE_NAMES = [["NONE", "Not a scheduled drug"], ["H", "Schedule H"], ["H1", "Schedule H1 (not for delivery)"], ["X", "Schedule X (not for delivery)"], ["NARCOTIC", "Narcotic / psychotropic (not for delivery)"]];

function Pharmacists() {
  const load = useLoad("/admin/rx/pharmacists");
  return (
    <details className="card mb-4">
      <summary className="cursor-pointer font-semibold">Registered pharmacists</summary>
      <p className="my-2 text-sm text-slate-600">A pharmacist can approve or reject prescriptions only after you record and check their State Pharmacy Council registration.</p>
      <State load={load}>{(rows) => !rows.length ? <p className="text-sm">Add a Pharmacist login in Staff Management first.</p> : rows.map((u: any) => (
        <div key={u.id} className="mb-3 border-t pt-3">
          <p className="mb-2 text-sm"><b>{u.name}</b> ({u.email}) · {u.profile ? `Verified: ${u.profile.regNo}, ${u.profile.council}` : "Not verified"}</p>
          <Form key={u.profile?.verifiedAt ?? "new"} initial={u.profile ?? {}} submit="Save and verify" done="Pharmacist verified" fields={[
            { name: "regNo", label: "Registration number", required: true }, { name: "council", label: "State Pharmacy Council", required: true },
            { name: "checked", label: "I have checked this registration and it is current", type: "checkbox" },
          ]} onSubmit={async (v) => { await api(`/admin/rx/pharmacists/${u.id}`, "PUT", v); await load.reload(); }} />
          {u.profile && <Button className="btn-red mt-2" confirm="Remove this pharmacist's approval rights?" done="Removed" onClick={async () => { await api(`/admin/rx/pharmacists/${u.id}`, "DELETE"); await load.reload(); }}>Remove verification</Button>}
        </div>
      ))}</State>
    </details>
  );
}

function QuoteBuilder({ r, onDone }: { r: any; onDone: () => void }) {
  const [q, setQ] = useState("");
  const [query, setQuery] = useState<string | null>(null);
  const found = useLoad(query === null ? null : `/admin/rx/products?q=${encodeURIComponent(query)}`);
  const [lines, setLines] = useState<Line[]>(() => (r.draft?.lines ?? []).map((l: any) => ({ ...l, stock: 0, quantity: String(l.quantity), price: String(l.price / 100) })));
  const [rx, setRx] = useState({ doctorName: "", doctorRegNo: "", date: "", course: "ACUTE", ...r.draft?.prescription });
  const [checks, setChecks] = useState({ genuine: false, noRestricted: false, district: false });
  const [note, setNote] = useState("");
  const { busy, run } = useAction();
  const set = (i: number, patch: Partial<Line>) => setLines(lines.map((l, n) => (n === i ? { ...l, ...patch } : l)));
  return (
    <form className="card space-y-3" onSubmit={async (e) => {
      e.preventDefault();
      const ok = await run(() => api(`/admin/rx/${r.id}/approve`, "POST", {
        lines: lines.map((l) => ({ productId: l.productId, quantity: Number(l.quantity), price: Math.round(Number(l.price) * 100), strength: l.strength, form: l.form, schedule: l.schedule || undefined })),
        prescription: rx, checks, note,
      }), "Approved. The quotation is sent to the customer.");
      if (ok) onDone();
    }}>
      <h2 className="font-semibold">Prepare medicine list and approve</h2>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="text-sm">Doctor name<input required value={rx.doctorName} onChange={(e) => setRx({ ...rx, doctorName: e.target.value })} /></label>
        <label className="text-sm">Doctor registration number<input required value={rx.doctorRegNo} onChange={(e) => setRx({ ...rx, doctorRegNo: e.target.value })} /></label>
        <label className="text-sm">Prescription date<input type="date" required value={rx.date} onChange={(e) => setRx({ ...rx, date: e.target.value })} /></label>
        <label className="text-sm">Illness type<select value={rx.course} onChange={(e) => setRx({ ...rx, course: e.target.value })}><option value="ACUTE">Acute (prescription up to 7 days old)</option><option value="CHRONIC">Chronic (up to 30 days old)</option></select></label>
      </div>
      <div className="flex gap-2">
        <input aria-label="Search medicines" placeholder="Search medicine, brand or composition" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); setQuery(q); } }} />
        <button type="button" className="btn-alt" onClick={() => setQuery(q)}>Find</button>
      </div>
      {query !== null && <State load={found}>{(rows) => <Table head={["Medicine", "Composition", "MRP", "Price", "Stock", ""]} empty="No matching product. Add it with Add Product first."
        rows={rows.map((p: any) => [`${p.name} ${p.packSize}`, p.composition, money(p.mrp), money(p.price), p.stock,
          <button type="button" className="btn-alt" disabled={!p.onlineSale || !p.stock || lines.some((l) => l.productId === p.id)} onClick={() => setLines([...lines, { productId: p.id, name: p.name, mrp: p.mrp, stock: p.stock, quantity: "1", price: String(p.price / 100), strength: "", form: "", schedule: "" }])}>Add</button>])} />}</State>}
      {lines.map((l, i) => (
        <fieldset key={l.productId} className="grid gap-2 rounded-lg border p-2 sm:grid-cols-5" aria-label={l.name}>
          <p className="text-sm font-semibold sm:col-span-5">{l.name} · MRP {money(l.mrp)}{l.stock ? ` · ${l.stock} in stock` : ""} <button type="button" className="ml-2 text-red-600 underline" onClick={() => setLines(lines.filter((_, n) => n !== i))}>Remove</button></p>
          <label className="text-sm">Strength<input required value={l.strength} placeholder="500 mg" onChange={(e) => set(i, { strength: e.target.value })} /></label>
          <label className="text-sm">Dosage form<input required value={l.form} placeholder="Tablet" onChange={(e) => set(i, { form: e.target.value })} /></label>
          <label className="text-sm">Quantity<input type="number" min={1} required value={l.quantity} onChange={(e) => set(i, { quantity: e.target.value })} /></label>
          <label className="text-sm">Price per unit (₹)<input type="number" min={0} step="0.01" required value={l.price} onChange={(e) => set(i, { price: e.target.value })} /></label>
          <label className="text-sm">Drug schedule<select required value={l.schedule} onChange={(e) => set(i, { schedule: e.target.value })}><option value="">Select…</option>{SCHEDULE_NAMES.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
        </fieldset>
      ))}
      {([["genuine", "I have checked the prescription: it is genuine, complete and not already used"], ["noRestricted", "There are no Schedule H1, X or narcotic medicines, and nothing is substituted"], ["district", "The delivery address is in the store's district"]] as const).map(([k, t]) => (
        <label key={k} className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1 size-4" required checked={checks[k]} onChange={(e) => setChecks({ ...checks, [k]: e.target.checked })} />{t}</label>
      ))}
      <label className="block text-sm">Note for the customer (optional)<input value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} /></label>
      <button className="btn" disabled={busy || !lines.length}>Approve and send quotation</button>
    </form>
  );
}

function Detail({ id, close }: { id: number; close: () => void }) {
  const load = useLoad(`/admin/rx/${id}`);
  const [text, setText] = useState("");
  return (
    <State load={load}>{(r) => {
      const open = !["ORDERED", "REJECTED"].includes(r.status);
      const send = (clarify: boolean) => async () => {
        if (!text.trim()) throw new Error("Write a message first");
        await api(`/admin/rx/${r.id}/message`, "POST", { text, clarify }); setText(""); await load.reload();
      };
      return (
        <div className="mb-4 space-y-3">
          <section className="card space-y-1 text-sm">
            <p className="flex justify-between gap-2"><b>{r.code} · {rxStage(r.status, r.order?.status)}</b><button type="button" className="btn-alt" onClick={close}>Close</button></p>
            <p>Patient: {r.patientName}, {r.mobile} · Account: {r.customer?.name} {r.customer?.phone}</p>
            <p>Delivery: {[r.address.name, r.address.phone, r.address.line1, r.address.line2, r.address.city, r.address.state, r.address.pincode].filter(Boolean).join(", ")}</p>
            {r.notes && <p>Customer note: {r.notes}</p>}
            <p>Files: {r.files.map((f: any, i: number) => <a key={f.id} className="mr-3 text-blue-700" target="_blank" href={`/api/files/${f.id}`}>Page {i + 1} ({f.mime === "application/pdf" ? "PDF" : "photo"})</a>)}</p>
            {r.files.filter((f: any) => f.mime !== "application/pdf").map((f: any) => <img key={f.id} src={`/api/files/${f.id}`} alt="Prescription page" className="max-h-96 rounded border" />)}
            {r.reused.length > 0 && <p role="alert" className="font-semibold text-red-600">The same file was also uploaded in {r.reused.join(", ")}. Check that it is not being used twice.</p>}
            {r.status === "REJECTED" && <p>Rejected: {r.reason}</p>}
            {r.order && <p>Order #{r.order.id}: {r.order.status} · {r.order.paymentMethod} {r.order.paymentStatus} · {money(r.order.total)}</p>}
            {r.draft && <p>Approved by {r.draft.reviewer.name} (Reg. {r.draft.reviewer.regNo}) · Dr. {r.draft.prescription.doctorName} (Reg. {r.draft.prescription.doctorRegNo}), dated {date(r.draft.prescription.date)}</p>}
          </section>
          {r.quote && <section className="card"><h2 className="mb-2 font-semibold">Quotation</h2><Bill quote={r.quote} /></section>}
          {!r.canReview && open && <p className="card text-sm">You can view this request. Only a verified registered pharmacist can review, approve or reject it.</p>}
          {r.canReview && ["SUBMITTED", "CHANGES_REQUESTED"].includes(r.status) && <Button done="Review started" onClick={async () => { await api(`/admin/rx/${r.id}/start`, "POST"); await load.reload(); }}>Start review</Button>}
          {r.messages.length > 0 && <section className="card space-y-1">{r.messages.map((m: any) => <p key={m.id} className="text-sm"><b>{m.fromPharmacy ? "Pharmacist" : "Customer"}:</b> {m.text}</p>)}</section>}
          {r.canReview && open && (
            <>
              <section className="card space-y-2">
                <label className="block text-sm">Message to customer<textarea rows={2} value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} /></label>
                <div className="flex flex-wrap gap-2">
                  <Button className="btn-alt" done="Clarification requested" onClick={send(true)}>Request clarification</Button>
                  <Button className="btn-alt" done="Message sent" onClick={send(false)}>Send message</Button>
                  <Button className="btn-red" done="Rejected" onClick={async () => { const reason = window.prompt("Reason for rejection"); if (!reason) throw new Error("Give a reason to reject"); await api(`/admin/rx/${r.id}/reject`, "POST", { reason }); await load.reload(); }}>Reject prescription</Button>
                </div>
              </section>
              {["SUBMITTED", "UNDER_REVIEW", "CHANGES_REQUESTED"].includes(r.status) && <QuoteBuilder r={r} onDone={load.reload} />}
            </>
          )}
        </div>
      );
    }}</State>
  );
}

/** A prescription sent with the upload form: review it here. It carries no address, so it cannot be quoted. */
function Upload({ u, canReview, done, close }: { u: any; canReview: boolean; done: () => void; close: () => void }) {
  const decide = async (status: "APPROVED" | "REJECTED", note: string) => { await api(`/admin/prescriptions/${u.id}`, "POST", { status, note }); done(); };
  return (
    <section className="card mb-4 space-y-2 text-sm" aria-label={`Upload #${u.id}`}>
      <p className="flex justify-between gap-2"><b>Upload #{u.id} · New, from the upload form</b><button type="button" className="btn-alt" onClick={close}>Close</button></p>
      <p>Customer: {u.name} {u.phone}</p>
      <p><a className="text-blue-700" target="_blank" href={`/api/files/${u.fileId}`}>Open file ({u.mime === "application/pdf" ? "PDF" : "photo"})</a></p>
      {u.mime.startsWith("image/") && <img src={`/api/files/${u.fileId}`} alt="Prescription page" className="max-h-96 rounded border" />}
      <p className="text-slate-600">No delivery address or patient name came with this upload. For a price quotation the customer must use “अपना पर्चा अपलोड करें”.</p>
      {canReview ? (
        <div className="flex flex-wrap gap-2">
          <Button done="Prescription approved" onClick={() => decide("APPROVED", "")}>Approve</Button>
          <Button className="btn-red" done="Prescription rejected" onClick={async () => { const reason = window.prompt("Reason for rejection"); if (!reason) throw new Error("Give a reason to reject"); await decide("REJECTED", reason); }}>Reject</Button>
        </div>
      ) : <p>Only a verified registered pharmacist can approve or reject here.</p>}
    </section>
  );
}

export function PrescriptionRequests() {
  const { user } = useApp();
  const [status, setStatus] = useState("");
  const [n, setN] = useState(1);
  const [selected, setSelected] = useState<number>();
  const [upload, setUpload] = useState<any>();
  const load = useLoad(`/admin/rx?status=${status}&page=${n}`);
  return (
    <>
      <Title actions={<button className="btn-alt" onClick={load.reload}>Refresh</button>}>Prescription Requests</Title>
      {user?.permissions.includes("owner") && <Pharmacists />}
      {selected && <Detail key={selected} id={selected} close={() => { setSelected(undefined); load.reload(); }} />}
      {upload && <Upload key={upload.id} u={upload} canReview={!!load.data?.canReview} close={() => setUpload(undefined)} done={() => { setUpload(undefined); load.reload(); }} />}
      <div className="mb-3"><Filter label="Status" value={status} onChange={(v) => { setStatus(v); setN(1); }} options={[["", "All"], ["SUBMITTED", "New"], ["UNDER_REVIEW", "Under review"], ["CLARIFICATION", "Waiting for clarification"], ["CHANGES_REQUESTED", "Changes requested"], ["QUOTED", "Waiting for customer"], ["ORDERED", "Ordered"], ["REJECTED", "Rejected"]]} /></div>
      <State load={load}>{(d) => (
        <>
          <Table head={["Request", "Date", "Patient", "Mobile", "Status", ""]} empty="No prescription requests."
            rows={[...(n === 1 ? d.uploads : []).map((u: any) => [`Upload #${u.id}`, date(u.createdAt), u.name, u.phone, "New, from upload form", <button className="btn-alt" onClick={() => { setSelected(undefined); setUpload(u); window.scrollTo(0, 0); }}>Open</button>]), ...d.rows.map((r: any) => [r.code, date(r.createdAt), r.patientName, r.mobile, <>{rxStage(r.status, r.orderStatus)}{r.waitingReply && <span className="ml-1 font-semibold text-red-600">· new message</span>}</>, <button className="btn-alt" onClick={() => { setSelected(r.id); window.scrollTo(0, 0); }}>Open</button>])]} />
          <Pager page={n} total={d.total} size={d.pageSize} onPage={setN} />
        </>
      )}</State>
    </>
  );
}
