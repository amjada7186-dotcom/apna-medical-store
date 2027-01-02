"use client";
import { useState } from "react";
import { LocalBadge } from "../local-delivery";
import { whatsAppLink } from "../product-extras";
import { api, Button, date, Form, label, money, State, useApp, useLoad } from "../ui";
import { Filter, List } from "./list";

const STATUSES = ["PENDING", "CONFIRMED", "PROCESSING", "PACKED", "OUT_FOR_DELIVERY", "DELIVERED", "RETURN_REQUESTED", "RETURNED", "CANCELLED"];
const ACTION: Record<string, string> = { CONFIRMED: "Confirm", PROCESSING: "Process", PACKED: "Mark packed", OUT_FOR_DELIVERY: "Send out for delivery", DELIVERED: "Complete delivery", CANCELLED: "Cancel order", RETURNED: "Accept return" };

export function Detail({ id, onClose, onChange }: { id: number; onClose: () => void; onChange: () => Promise<void> }) {
  const load = useLoad(`/admin/orders/${id}`);
  const { user } = useApp();
  const change = async (status: string, extra: object = {}) => { await api(`/admin/orders/${id}/status`, "POST", { status, ...extra }); await load.reload(); await onChange(); };
  return (
    <State load={load}>{(o) => {
      const a = o.address;
      return (
        <div className="card mb-4 space-y-3 border-blue-500" data-testid="order-detail">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-bold">Order #{o.id} — {label(o.status)}</h2>
            <div className="flex gap-2">
              {o.invoice && <a className="btn-alt" href={`/api/admin/orders/${o.id}/invoice`}>Invoice PDF</a>}
              <button className="btn-alt" onClick={() => window.print()}>Print</button>
              {(o.user.phone || a.phone) && <a className="btn-alt" target="_blank" rel="noopener noreferrer" title="Opens WhatsApp with the message filled in. Send only to customers who agree to WhatsApp messages."
                href={whatsAppLink(o.user.phone || a.phone, `Hello ${o.user.name || a.name}, your Apna Medical Store order #${o.id} dated ${date(o.createdAt)}, amount ${money(o.total)}, is now: ${label(o.status)}.`)}>WhatsApp customer</a>}
              <button className="btn-alt" onClick={onClose}>Close</button>
            </div>
          </div>
          <p className="text-sm">{o.user.name || "Customer"} · {o.user.phone}<br />{a.name}, {a.phone}, {[a.line1, a.line2, a.city, a.state, a.pincode].filter(Boolean).join(", ")}</p>
          <LocalBadge address={a} />
          <ul className="text-sm">{o.items.map((i: any) => <li key={i.id}>{i.name} × {i.quantity} = {money(i.price * i.quantity)} <span className="text-slate-500">({i.allocations.map((x: any) => `batch ${x.batchNo} ×${x.qty}`).join(", ")})</span></li>)}</ul>
          <p><b>{money(o.total)}</b> · {o.paymentMethod} · {label(o.paymentStatus)}{o.upiRef && ` · UTR ${o.upiRef}`}</p>
          {o.prescription && <p className="text-sm">Prescription #{o.prescription.id}: {label(o.prescription.status)} {user!.permissions.includes("prescriptions") && <a className="text-blue-700" target="_blank" href={`/api/files/${o.prescription.fileId}`}>View file</a>}</p>}
          <ul className="text-xs text-slate-500">{o.events.map((e: any) => <li key={e.id}>{date(e.createdAt)} — {label(e.status)} {e.note}</li>)}</ul>
          <div className="flex flex-wrap gap-2">
            {o.next.filter((s: string) => !["CANCELLED", "RETURN_REQUESTED", "RETURNED"].includes(s) && o.status !== "RETURN_REQUESTED").map((s: string) => <Button key={s} done="Status updated" onClick={() => change(s)}>{ACTION[s]}</Button>)}
          </div>
          {o.status === "RETURN_REQUESTED" && <div className="flex flex-wrap gap-2">
            <Button done="Return accepted" onClick={() => change("RETURNED", { restock: true })}>Accept return and restock</Button>
            <Button className="btn-alt" done="Return accepted" onClick={() => change("RETURNED", { restock: false })}>Accept, do not restock</Button>
            <Button className="btn-red" done="Return rejected" onClick={() => change("DELIVERED", { note: "Return rejected" })}>Reject return</Button>
          </div>}
          {o.next.includes("CANCELLED") && <Form fields={[{ name: "note", label: "Cancellation reason", required: true }]} submit="Cancel order" done="Order cancelled" onSubmit={(v) => change("CANCELLED", v)} />}
          {user!.permissions.includes("delivery") && !["DELIVERED", "CANCELLED", "RETURNED"].includes(o.status) && (
            <Form fields={[{ name: "deliveryName", label: "Delivery person", required: true }, { name: "deliveryPhone", label: "Delivery mobile", type: "tel", required: true }]} initial={o} submit="Assign delivery"
              onSubmit={async (v) => { await api(`/admin/orders/${id}/delivery`, "POST", v); await load.reload(); await onChange(); }} />
          )}
        </div>
      );
    }}</State>
  );
}

export function Orders({ delivery }: { delivery?: boolean }) {
  const [status, setStatus] = useState(delivery ? "PACKED,OUT_FOR_DELIVERY" : "");
  const [open, setOpen] = useState<number>();
  return (
    <List key={status} title={delivery ? "Delivery" : "Orders"} path={`/admin/orders?status=${status}`} head={["Order", "Date", "Customer", "Total", "Status", "Payment", delivery ? "Delivery person" : "", ""]}
      filters={<Filter label="Status" value={status} onChange={setStatus} options={[["", "All statuses"], ...(delivery ? [["PACKED,OUT_FOR_DELIVERY", "Ready / on the way"] as [string, string]] : []), ...STATUSES.map((s) => [s, label(s)] as [string, string])]} />}
      above={(reload) => open ? <Detail key={open} id={open} onClose={() => setOpen(undefined)} onChange={reload} /> : null}
      row={(o) => [`#${o.id}`, date(o.createdAt), `${o.user.name || ""} ${o.user.phone ?? ""}`, money(o.total), label(o.status), label(o.paymentStatus), delivery ? o.deliveryName || "Not assigned" : "",
        <button className="btn-alt whitespace-nowrap" onClick={() => { setOpen(o.id); window.scrollTo(0, 0); }}>View details</button>]} />
  );
}
