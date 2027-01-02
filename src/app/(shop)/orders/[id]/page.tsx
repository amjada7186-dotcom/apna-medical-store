"use client";
import { useParams, useRouter } from "next/navigation";
import { Customer } from "@/components/account";
import { LocalBadge } from "@/components/local-delivery";
import { whatsAppLink } from "@/components/product-extras";
import { api, Button, date, Form, label, money, State, Table, Title, useApp, useLoad } from "@/components/ui";

const STEPS = ["PENDING", "CONFIRMED", "PROCESSING", "PACKED", "OUT_FOR_DELIVERY", "DELIVERED"];

function Order() {
  const { id } = useParams();
  const load = useLoad(`/orders/${id}`);
  const whatsApp = useLoad("/whatsapp").data;
  const router = useRouter();
  const { toast } = useApp();
  return (
    <State load={load}>{(o) => (
      <div className="space-y-4">
        <Title actions={<>
          <button className="btn-alt" onClick={load.reload}>Refresh</button>
          {o.invoice && <a className="btn-alt" href={`/api/orders/${o.id}/invoice`}>Download invoice</a>}
          <button className="btn-alt" onClick={() => window.print()}>Print</button>
          {whatsApp?.enabled && <a className="btn-alt" target="_blank" rel="noopener noreferrer"
            href={whatsAppLink(whatsApp.number, `Hello Apna Medical Store, my order #${o.id} dated ${date(o.createdAt)}. Amount ${money(o.total)}. Status: ${label(o.status)}.`)}>Share on WhatsApp</a>}
          <Button onClick={async () => { const r = await api(`/orders/${o.id}/reorder`, "POST"); if (r.skipped.length) toast(`Not available: ${r.skipped.join(", ")}`, true); router.push("/cart"); }}>Reorder</Button>
        </>}>Order #{o.id}</Title>
        <div className="card">
          <p data-testid="order-status">Status: <b>{label(o.status)}</b> · Payment: {o.paymentMethod} ({label(o.paymentStatus)})</p>
          {STEPS.includes(o.status) && <ol className="mt-3 flex flex-wrap gap-2 text-xs">{STEPS.map((s, i) => <li key={s} className={`rounded-full px-3 py-1 ${i <= STEPS.indexOf(o.status) ? "bg-green-600 text-white" : "bg-slate-200"}`}>{label(s)}</li>)}</ol>}
          <LocalBadge address={o.address} />
          {o.deliveryName && <p className="mt-2 text-sm">Delivery by {o.deliveryName}, {o.deliveryPhone}</p>}
          {o.cancelReason && <p className="mt-2 text-sm">Cancelled: {o.cancelReason}</p>}
          <ul className="mt-2 text-sm text-slate-500">{o.events.map((e: any) => <li key={e.id}>{date(e.createdAt)} — {label(e.status)} {e.note}</li>)}</ul>
        </div>
        {o.upi && (
          <div className="card text-center">
            <p>Pay {money(o.total)} to <b>{o.upi.upiId}</b></p>
            <img src={o.upi.qr} alt="UPI QR code" className="mx-auto" />
            <a className="btn-alt" href={o.upi.link}>Open UPI app</a>
            <Form fields={[{ name: "upiRef", label: "12-digit UPI reference (UTR) after paying", required: true }]} submit="Submit payment reference" done="Submitted for verification"
              onSubmit={async (v) => { await api(`/orders/${o.id}/payment`, "POST", v); await load.reload(); }} />
          </div>
        )}
        <Table head={["Item", "Qty", "Price", "Amount"]} rows={o.items.map((i: any) => [i.name, i.quantity, money(i.price), money(i.price * i.quantity)])} />
        <p className="text-right">Discount {money(o.discount)} · Delivery {money(o.deliveryFee)} · <b>Total {money(o.total)}</b></p>
        {["PENDING", "CONFIRMED", "PROCESSING"].includes(o.status) && <div className="card"><Form fields={[{ name: "reason", label: "Reason for cancellation", required: true }]} submit="Cancel order" done="Order cancelled" onSubmit={async (v) => { await api(`/orders/${o.id}/cancel`, "POST", v); await load.reload(); }} /></div>}
        {o.status === "DELIVERED" && <div className="card"><Form fields={[{ name: "reason", label: "Reason for return", required: true }]} submit="Request return" done="Return requested" onSubmit={async (v) => { await api(`/orders/${o.id}/return`, "POST", v); await load.reload(); }} /></div>}
      </div>
    )}</State>
  );
}
export default function Page() { return <Customer><Order /></Customer>; }
