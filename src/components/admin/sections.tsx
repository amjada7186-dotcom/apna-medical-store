"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { api, Button, date, Field, Form, label, money, State, Table, Title, useAction, useApp, useLoad } from "../ui";
import { Filter, List } from "./list";
import { ImageManager } from "./products";

export function Dashboard() {
  const load = useLoad("/admin/dashboard");
  const cards: [string, string, string][] = [["salesToday", "Sales delivered today", "reports"], ["ordersToday", "Orders today", "orders"], ["pendingOrders", "Pending orders", "orders"],
    ["pendingPrescriptions", "Prescriptions to review", "prescriptions"], ["paymentsToVerify", "Payments to verify", "payments"], ["lowStock", "Low stock products", "inventory"],
    ["expiringIn90Days", "Batches expiring in 90 days", "expiry"], ["products", "Active products", "products"], ["customers", "Customers", "customers"]];
  return (
    <>
      <Title actions={<button className="btn-alt" onClick={load.reload}>Refresh</button>}>Dashboard</Title>
      <State load={load}>{(d) => <div className="grid grid-cols-2 gap-3 md:grid-cols-3">{cards.filter(([k]) => d[k] !== undefined).map(([k, t, href]) => (
        <Link key={k} href={`/admin/${href}`} className="card hover:border-blue-500"><p className="text-sm text-slate-500">{t}</p><p className="text-2xl font-bold" data-testid={k}>{k === "salesToday" ? money(d[k]) : d[k]}</p></Link>
      ))}</div>}</State>
    </>
  );
}

export function Images() {
  const [id, setId] = useState<number>();
  const zip = useAction();
  const [result, setResult] = useState<any>();
  return (
    <>
      <Title>Product Images</Title>
      <form className="card mb-4 space-y-2" onSubmit={(e) => { e.preventDefault(); const body = new FormData(e.currentTarget); zip.run(async () => setResult(await api("/admin/images/zip", "POST", body)), "ZIP processed"); }}>
        <p className="text-sm">ZIP import: name each image after its SKU, for example <code>ABC-1.jpg</code>, <code>ABC-1_2.jpg</code>.</p>
        <input type="file" name="file" accept=".zip" required aria-label="ZIP file" />
        <button className="btn" disabled={zip.busy}>{zip.busy ? "Uploading…" : "Upload ZIP"}</button>
        {result && <p className="text-sm">{result.added} added. {result.skipped.join("; ")}</p>}
      </form>
      {id && <div className="mb-4"><ImageManager key={id} productId={id} /></div>}
      <List title="Choose a product" path="/admin/products" head={["SKU", "Name", "Images", ""]} row={(p) => [p.sku, p.name, p.images.length, <button className="btn-alt" onClick={() => setId(p.id)}>Manage images</button>]} />
    </>
  );
}

export function Import({ kind }: { kind: "csv" | "xlsx" }) {
  const { busy, run } = useAction();
  const [result, setResult] = useState<any>();
  const form = useRef<HTMLFormElement>(null);
  const send = (dryRun: boolean) => {
    if (!form.current!.reportValidity()) return;
    const body = new FormData(form.current!);
    body.set("dryRun", String(dryRun));
    run(async () => setResult(await api("/admin/import/products", "POST", body)));
  };
  return (
    <>
      <Title actions={<a className="btn-alt" href={`/api/admin/export/products?format=${kind}&template=1`}>Download template</a>}>{kind === "csv" ? "CSV Import" : "Excel Import"}</Title>
      <form ref={form} className="card space-y-3" onSubmit={(e) => e.preventDefault()}>
        <p className="text-sm">Rows are matched by SKU: new SKUs are created, existing ones are updated. Blank cells are left unchanged. Fill batchNo, expiry (YYYY-MM-DD) and quantity to <b>add</b> stock. If any row has an error, nothing is saved.</p>
        <input type="file" name="file" accept={`.${kind}`} required aria-label="Import file" />
        <div className="flex gap-2"><button type="button" className="btn-alt" disabled={busy} onClick={() => send(true)}>Check file</button><button type="button" className="btn" disabled={busy} onClick={() => send(false)}>{busy ? "Working…" : "Import"}</button></div>
        {result && <div className="text-sm" data-testid="import-result">
          <p className={result.errors.length ? "text-red-600" : "text-green-700"}>{result.saved ? "Imported" : result.errors.length ? "Nothing was saved" : "File is valid"}: {result.created} new, {result.updated} updated.</p>
          <ul>{result.errors.map((e: string) => <li key={e}>{e}</li>)}</ul>
        </div>}
      </form>
    </>
  );
}

export function Export({ kind }: { kind: "csv" | "xlsx" }) {
  return <><Title>{kind === "csv" ? "CSV Export" : "Excel Export"}</Title><div className="card"><p className="mb-3 text-sm">Downloads every product. Stock columns are left blank so re-importing the file does not add stock twice.</p><a className="btn" href={`/api/admin/export/products?format=${kind}`}>Download products</a></div></>;
}

type Detector = { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> };

export function Barcode() {
  const [code, setCode] = useState("");
  const [camera, setCamera] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const { toast } = useApp();
  const load = useLoad(code ? `/admin/barcode/${encodeURIComponent(code)}` : null);
  useEffect(() => {
    if (!camera) return;
    let stream: MediaStream | undefined, timer: ReturnType<typeof setInterval>, stopped = false;
    (async () => {
      const Ctor = (window as any).BarcodeDetector;
      if (!Ctor) throw new Error("Camera scanning is not supported in this browser. Use a USB scanner or type the code.");
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      if (stopped) return stream.getTracks().forEach((t) => t.stop());
      video.current!.srcObject = stream;
      await video.current!.play();
      const detector: Detector = new Ctor();
      timer = setInterval(async () => {
        const found = await detector.detect(video.current!).catch(() => []);
        if (found[0]) { setCode(found[0].rawValue); setCamera(false); }
      }, 400);
    })().catch((e) => { toast(e.message, true); setCamera(false); });
    return () => { stopped = true; clearInterval(timer); stream?.getTracks().forEach((t) => t.stop()); };
  }, [camera, toast]);
  return (
    <>
      <Title actions={<button className="btn-alt" onClick={() => setCamera(!camera)}>{camera ? "Stop camera" : "Scan with camera"}</button>}>Barcode Scanner</Title>
      <form className="mb-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); setCode(String(new FormData(e.currentTarget).get("code")).trim()); }}>
        <input name="code" autoFocus placeholder="Scan or type a barcode / SKU" aria-label="Barcode" /><button className="btn">Look up</button>
      </form>
      {camera && <video ref={video} className="mb-3 max-h-72 w-full rounded bg-black" muted playsInline />}
      {code && <State load={load}>{(p) => <div className="card"><h2 className="font-bold">{p.name}</h2><p className="text-sm">SKU {p.sku} · {money(p.price)} · MRP {money(p.mrp)}</p>
        <Table head={["Batch", "Expiry", "Quantity"]} rows={p.batches.map((b: any) => [b.batchNo, date(b.expiry), b.quantity])} empty="No stock batches." />
        <Link className="btn-alt mt-2" href="/admin/batches">Add stock</Link></div>}</State>}
    </>
  );
}

export function Inventory() {
  const [low, setLow] = useState("");
  return (
    <>
      <List key={low} title="Inventory" path={`/admin/inventory?low=${low}`} head={["SKU", "Product", "Sellable stock", "Alert level"]}
        filters={<Filter label="Stock level" value={low} onChange={setLow} options={[["", "All stock"], ["1", "Low stock only"]]} />}
        row={(p) => [p.sku, p.name, <span className={p.stock <= p.lowStockAt ? "font-bold text-red-600" : ""}>{p.stock}</span>, p.lowStockAt]} />
      <div className="mt-8"><List title="Stock movement history" path="/admin/movements" search={false} head={["Date", "Product", "Change", "Reason", "Reference"]}
        row={(m) => [date(m.createdAt), m.product, m.change > 0 ? `+${m.change}` : m.change, label(m.reason), m.ref]} /></div>
    </>
  );
}

function useOptions(path: string, name = "name") {
  const d = useLoad(path).data;
  return (d?.rows ?? []).map((r: any) => [r.id, r[name]] as [number, string]);
}

export function Batches() {
  const branches = useOptions("/admin/branches");
  const [q, setQ] = useState("");
  const found = useLoad(`/admin/inventory?q=${encodeURIComponent(q)}`);
  const [version, setVersion] = useState(0);
  const [row, setRow] = useState<any>(null);
  return (
    <>
      <div className="card mb-4">
        <h2 className="mb-2 font-semibold">Add stock batch</h2>
        <input className="mb-2" placeholder="Find product by name or SKU" aria-label="Find product" onChange={(e) => setQ(e.target.value)} />
        <Form reset submit="Add batch" done="Stock added" fields={[
          { name: "productId", label: "Product", type: "select", required: true, options: (found.data?.rows ?? []).map((p: any) => [p.id, `${p.name} (${p.sku})`]) },
          { name: "branchId", label: "Branch", type: "select", required: true, options: branches },
          { name: "batchNo", label: "Batch number", required: true }, { name: "expiry", label: "Expiry date", type: "date", required: true },
          { name: "quantity", label: "Quantity", type: "number", required: true }, { name: "costPrice", label: "Cost price (₹)", type: "money" },
        ]} onSubmit={async (v) => { await api("/admin/batches", "POST", v); setVersion((n) => n + 1); }} />
      </div>
      {row && <div className="card mb-4"><h2 className="mb-2 font-semibold">Adjust {row.product.name}, batch {row.batchNo} (now {row.quantity})</h2>
        <Form key={row.id} fields={[{ name: "change", label: "Change (use − to remove)", type: "number", required: true }, { name: "reason", label: "Reason", required: true }]} submit="Adjust stock" onCancel={() => setRow(null)}
          onSubmit={async (v) => { await api(`/admin/batches/${row.id}/adjust`, "POST", v); setRow(null); setVersion((n) => n + 1); }} /></div>}
      <List key={version} title="Batch Management" path="/admin/batches" head={["Product", "Branch", "Batch", "Expiry", "Qty", ""]}
        row={(b) => [b.product.name, b.branch.name, b.batchNo, date(b.expiry), b.quantity, <button className="btn-alt" onClick={() => { setRow(b); window.scrollTo(0, 0); }}>Adjust</button>]} />
    </>
  );
}

export function Expiry() {
  const [days, setDays] = useState("90");
  return (
    <List key={days} title="Expiry Management" path={`/admin/batches?expiring=${days}`} head={["Product", "Branch", "Batch", "Expiry", "Qty", ""]}
      filters={<Filter label="Period" value={days} onChange={setDays} options={[["expired", "Already expired"], ["30", "Next 30 days"], ["90", "Next 90 days"], ["180", "Next 180 days"]]} />}
      row={(b, reload) => [b.product.name, b.branch.name, b.batchNo, date(b.expiry), b.quantity,
        <Button className="btn-red" confirm={`Remove all ${b.quantity} units of batch ${b.batchNo} from stock?`} done="Written off"
          onClick={async () => { await api(`/admin/batches/${b.id}/adjust`, "POST", { change: -b.quantity, reason: "Expiry write-off" }); await reload(); }}>Write off</Button>]} />
  );
}

export function Purchases() {
  const suppliers = useOptions("/admin/suppliers"), branches = useOptions("/admin/branches");
  const [items, setItems] = useState<any[]>([]);
  const [version, setVersion] = useState(0);
  return (
    <>
      <div className="card mb-4 space-y-3">
        <h2 className="font-semibold">New purchase: 1. add items</h2>
        <Form reset submit="Add item" done="Item added" fields={[
          { name: "sku", label: "Product SKU", required: true }, { name: "batchNo", label: "Batch number", required: true }, { name: "expiry", label: "Expiry date", type: "date", required: true },
          { name: "quantity", label: "Quantity", type: "number", required: true }, { name: "costPrice", label: "Cost per unit (₹)", type: "money", required: true },
        ]} onSubmit={async (v) => setItems((x) => [...x, v])} />
        <Table head={["SKU", "Batch", "Expiry", "Qty", "Cost", ""]} empty="No items added yet." rows={items.map((i, n) => [i.sku, i.batchNo, i.expiry, i.quantity, money(i.costPrice), <button className="btn-red" onClick={() => setItems(items.filter((_, k) => k !== n))}>Remove</button>])} />
        <h2 className="font-semibold">2. Save purchase (adds stock)</h2>
        <Form reset submit="Save purchase" fields={[{ name: "supplierId", label: "Supplier", type: "select", options: suppliers, required: true }, { name: "branchId", label: "Branch", type: "select", options: branches, required: true }, { name: "invoiceNo", label: "Supplier invoice number", required: true }]}
          onSubmit={async (v) => { await api("/admin/purchases", "POST", { ...v, items }); setItems([]); setVersion((n) => n + 1); }} />
      </div>
      <List key={version} title="Purchases" path="/admin/purchases" head={["Date", "Supplier", "Invoice", "Items", "Total"]} row={(p) => [date(p.createdAt), p.supplier.name, p.invoiceNo, p.items.map((i: any) => `${i.sku}×${i.quantity}`).join(", "), money(p.total)]} />
    </>
  );
}

export function Customers() {
  return <List title="Customers" path="/admin/customers" head={["Name", "Mobile", "Email", "Orders", "Joined", "Access"]}
    row={(u, reload) => [u.name, u.phone, u.email, u._count.orders, date(u.createdAt),
      <Button className={u.active ? "btn-red" : "btn-alt"} confirm={u.active ? "Block this customer?" : undefined} done="Updated" onClick={async () => { await api(`/admin/customers/${u.id}/active`, "POST", { active: !u.active }); await reload(); }}>{u.active ? "Block" : "Unblock"}</Button>]} />;
}

export function Prescriptions() {
  const [status, setStatus] = useState("PENDING");
  return <List key={status} title="Prescriptions" path={`/admin/prescriptions?status=${status}`} search={false} head={["No.", "Customer", "Date", "File", "Status", "Review"]}
    filters={<Filter label="Status" value={status} onChange={setStatus} options={[["PENDING", "Pending"], ["APPROVED", "Approved"], ["REJECTED", "Rejected"], ["", "All"]]} />}
    row={(r, reload) => [`#${r.id}`, `${r.user.name} ${r.user.phone}`, date(r.createdAt), <a className="text-blue-700" target="_blank" href={`/api/files/${r.fileId}`}>View</a>,
      <>{label(r.status)}<br /><span className="text-xs">{r.orders.map((o: any) => `Order #${o.id}: ${o.items.map((i: any) => i.name).join(", ")}`).join("; ")}</span></>,
      r.status === "PENDING" ? <div className="space-y-2">
        <Button done="Approved" onClick={async () => { await api(`/admin/prescriptions/${r.id}`, "POST", { status: "APPROVED" }); await reload(); }}>Approve</Button>
        <Button className="btn-red" onClick={async () => { const note = window.prompt("Reason for rejection"); if (!note) return; await api(`/admin/prescriptions/${r.id}`, "POST", { status: "REJECTED", note }); await reload(); }}>Reject</Button>
      </div> : r.note]} />;
}

export function Payments() {
  const [status, setStatus] = useState("SUBMITTED");
  const act = async (id: number, action: string, reload: () => Promise<void>) => { await api(`/admin/orders/${id}/payment`, "POST", { action }); await reload(); };
  return <List key={status} title="Payments" path={`/admin/orders?payment=${status}`} head={["Order", "Customer", "Amount", "Method", "UTR", "Status", "Action"]}
    filters={<Filter label="Payment status" value={status} onChange={setStatus} options={[["SUBMITTED", "To verify"], ["UNPAID", "Unpaid"], ["PAID", "Paid"], ["REFUND_DUE", "Refund due"], ["REFUND_CHECK", "Check for refund"], ["REFUNDED", "Refunded"], ["", "All"]]} />}
    row={(o, reload) => [`#${o.id}`, o.user.phone, money(o.total), o.paymentMethod, o.upiRef, label(o.paymentStatus),
      o.paymentStatus === "SUBMITTED" ? <div className="flex gap-1">
        <Button confirm="Have you checked this amount in your bank or UPI app?" done="Payment approved" onClick={() => act(o.id, "APPROVE", reload)}>Approve</Button>
        <Button className="btn-red" done="Payment rejected" onClick={() => act(o.id, "REJECT", reload)}>Reject</Button>
      </div> : o.paymentStatus.startsWith("REFUND_") ? <Button className="btn-alt" confirm="Has the refund been sent?" done="Marked refunded" onClick={() => act(o.id, "REFUNDED", reload)}>Mark refunded</Button> : ""]} />;
}

export function Invoices() {
  return <List title="Invoices" path="/admin/invoices" head={["Invoice", "Order", "Date", "Customer", "Total", ""]}
    row={(i) => [`INV-${String(i.id).padStart(6, "0")}`, `#${i.orderId}`, date(i.createdAt), i.order.user.phone, money(i.order.total), <a className="btn-alt" href={`/api/admin/orders/${i.orderId}/invoice`}>Download</a>]} />;
}

export function Discounts() {
  return <List title="Discounts" path="/admin/discounts"
    // Flat amounts are typed in rupees and stored in paise.
    toForm={(c) => (c.type === "FLAT" ? { ...c, value: c.value / 100 } : c)} fromForm={(v) => (v.type === "FLAT" ? { ...v, value: Math.round(v.value * 100) } : v)} addLabel="Add coupon" head={["Code", "Discount", "Minimum order", "Expires", "Active"]}
    fields={[{ name: "code", label: "Code", required: true }, { name: "type", label: "Type", type: "select", required: true, options: [["PERCENT", "Percent"], ["FLAT", "Flat amount (₹)"]] },
      { name: "value", label: "Value (% or ₹)", type: "number", required: true }, { name: "minOrder", label: "Minimum order (₹)", type: "money" }, { name: "expiresAt", label: "Last valid day", type: "date" }, { name: "active", label: "Active", type: "checkbox", value: true }]}
    row={(c) => [c.code, c.type === "PERCENT" ? `${c.value}%` : money(c.value), money(c.minOrder), c.expiresAt ? date(c.expiresAt) : "Never", c.active ? "Yes" : "No"]} />;
}

export function Reports() {
  const [query, setQuery] = useState({ type: "sales", from: "", to: "" });
  const qs = `from=${query.from}&to=${query.to}`;
  const load = useLoad(`/admin/reports/${query.type}?${qs}`);
  return (
    <>
      <Title actions={<><a className="btn-alt" href={`/api/admin/reports/${query.type}?${qs}&format=csv`}>Export CSV</a><a className="btn-alt" href={`/api/admin/reports/${query.type}?${qs}&format=xlsx`}>Export Excel</a><button className="btn-alt" onClick={() => window.print()}>Print</button></>}>Reports</Title>
      <div className="card no-print mb-3"><Form fields={[{ name: "type", label: "Report", type: "select", required: true, options: [["sales", "Sales by day (delivered)"], ["products", "Product sales"], ["gst", "GST summary"], ["stock", "Current stock value"]] }, { name: "from", label: "From", type: "date" }, { name: "to", label: "To", type: "date" }]}
        initial={query} submit="Show report" done="" onSubmit={async (v) => setQuery({ type: v.type, from: v.from, to: v.to })} /></div>
      <State load={load}>{(d) => <Table head={Object.keys(d.rows[0] ?? {})} rows={d.rows.map((r: any) => Object.values(r))} empty="No data for this period." />}</State>
    </>
  );
}

const ROLES: [string, string][] = [["ADMIN", "Admin (full access)"], ["MANAGER", "Manager"], ["PHARMACIST", "Pharmacist"], ["STAFF", "Counter / delivery staff"]];

export function Staff() {
  const branches = useOptions("/admin/branches");
  return <List title="Staff Management" path="/admin/staff" addLabel="Add staff" canDelete={false} head={["Name", "Email", "Role", "Active"]}
    fields={[{ name: "name", label: "Name", required: true }, { name: "email", label: "Email", type: "email", required: true }, { name: "role", label: "Role", type: "select", options: ROLES, required: true },
      { name: "branchId", label: "Branch", type: "select", options: branches }, { name: "password", label: "Password (blank keeps current)", type: "password" }, { name: "active", label: "Active (untick to remove access)", type: "checkbox", value: true }]}
    row={(u) => [u.name, u.email, label(u.role), u.active ? "Yes" : "No"]} />;
}

export function Branches() {
  return <List title="Branch Management" path="/admin/branches" addLabel="Add branch" head={["Name", "Address", "Phone", "Online orders", "Active"]}
    fields={[{ name: "name", label: "Name", required: true }, { name: "address", label: "Address" }, { name: "phone", label: "Phone" }, { name: "isDefault", label: "Serves online orders (default)", type: "checkbox" }, { name: "active", label: "Active", type: "checkbox", value: true }]}
    row={(b) => [b.name, b.address, b.phone, b.isDefault ? "Yes" : "", b.active ? "Yes" : "No"]} />;
}

const STORE_FIELDS: Field[] = [
  ...(["storeName:Store name", "phone:Phone", "email:Email", "address:Address", "hours:Opening hours", "gstin:GSTIN", "drugLicence:Drug licence number", "pharmacistName:Pharmacist name", "pharmacistRegNo:Pharmacist registration number", "banner:Home page banner text"].map((s) => { const [name, text] = s.split(":"); return { name, label: text }; })),
  { name: "deliveryFee", label: "Delivery fee (₹)", type: "money" }, { name: "freeDeliveryAbove", label: "Free delivery above (₹)", type: "money" }, { name: "returnDays", label: "Return period (days)", type: "number" },
  { name: "deliveryPincodes", label: "Delivery pincodes (comma separated; blank = all)", type: "textarea" }, { name: "about", label: "About Us", type: "textarea" }, { name: "privacy", label: "Privacy Policy", type: "textarea" }, { name: "terms", label: "Terms and Conditions", type: "textarea" },
];

export function Settings({ payment }: { payment?: boolean }) {
  const load = useLoad("/store");
  const fields: Field[] = payment ? [{ name: "codEnabled", label: "Cash on delivery", type: "checkbox" }, { name: "upiEnabled", label: "UPI QR payments", type: "checkbox" }, { name: "upiId", label: "UPI ID" }, { name: "upiName", label: "Payee name" }] : STORE_FIELDS;
  return <><Title>{payment ? "Payment Settings" : "Store Settings"}</Title><State load={load}>{(s) => <div className="card"><Form fields={fields} initial={s} submit="Save settings" onSubmit={(v) => api(payment ? "/admin/payment-settings" : "/admin/settings", "PUT", v)} /></div>}</State>{!payment && <WhatsAppSettings />}</>;
}

function WhatsAppSettings() {
  const load = useLoad("/whatsapp");
  return (
    <div className="card mt-4" data-testid="whatsapp-settings">
      <h2 className="mb-1 font-semibold">WhatsApp support and order messages</h2>
      <p className="mb-2 text-sm text-slate-500">Messages are not sent automatically. The chat button, and the WhatsApp buttons on an order, open WhatsApp with the text filled in and a person presses Send. Automatic sending needs a WhatsApp Business API provider, which is not connected.</p>
      <State load={load}>{(w) => <Form initial={w} submit="Save WhatsApp settings" onSubmit={async (v) => { await api("/admin/whatsapp", "PUT", v); await load.reload(); }}
        fields={[{ name: "enabled", label: "Show the WhatsApp button", type: "checkbox" }, { name: "number", label: "WhatsApp support number (10 digits)", type: "tel", required: true }, { name: "message", label: "Default chat message", type: "textarea", required: true }]} />}</State>
    </div>
  );
}

export function Notifications() {
  return (
    <>
      <Title>Notifications</Title>
      <div className="card mb-6"><h2 className="mb-2 font-semibold">Send to all customers (in-app)</h2>
        <Form reset submit="Send" done="Notification sent" fields={[{ name: "title", label: "Title", required: true }, { name: "body", label: "Message", type: "textarea", required: true }]} onSubmit={(v) => api("/admin/notifications", "POST", v)} /></div>
      <List title="Customer messages" path="/admin/tickets" head={["Date", "Name", "Contact", "Message", "Status"]}
        row={(t, reload) => [date(t.createdAt), t.name, t.contact, t.message, t.status === "OPEN" ? <Button className="btn-alt" done="Closed" onClick={async () => { await api(`/admin/tickets/${t.id}/close`, "POST"); await reload(); }}>Close</Button> : "Closed"]} />
    </>
  );
}

export function Logs() {
  return <List title="Activity Logs" path="/admin/logs" head={["Date", "Staff", "Action", "Detail"]} row={(l) => [new Date(l.createdAt).toLocaleString("en-IN"), l.user, label(l.action), l.detail]} />;
}

export function Profile() {
  const { user, reload } = useApp();
  return (
    <>
      <Title>Admin Profile</Title>
      <div className="card mb-4"><p className="mb-2 text-sm">{user!.email} · {user!.role}</p><Form fields={[{ name: "name", label: "Name", required: true }]} initial={user!} submit="Update name" onSubmit={async (v) => { await api("/me", "PUT", v); await reload(); }} /></div>
      <div className="card"><h2 className="mb-2 font-semibold">Change password</h2><Form reset submit="Change password" done="Password changed" fields={[{ name: "current", label: "Current password", type: "password", required: true }, { name: "next", label: "New password (10+ characters)", type: "password", required: true }]} onSubmit={(v) => api("/me/password", "PUT", v)} /></div>
    </>
  );
}
