"use client";
import Link from "next/link";
import { ProductImage } from "../shop";
import { useState } from "react";
import { api, Button, Field, Form, money, State, Table, Title, useAction, useLoad } from "../ui";
import { List } from "./list";

export function productFields(categories: any[]): Field[] {
  return [
    { name: "sku", label: "SKU", required: true }, { name: "name", label: "Name", required: true }, { name: "barcode", label: "Barcode" },
    { name: "categoryId", label: "Category", type: "select", options: categories.map((c) => [c.id, c.name]) },
    { name: "brand", label: "Brand" }, { name: "composition", label: "Composition" }, { name: "manufacturer", label: "Manufacturer" }, { name: "packSize", label: "Pack size" },
    { name: "strength", label: "Strength" }, { name: "offer", label: "Offer text shown to customers" },
    { name: "mrp", label: "MRP (₹)", type: "money", required: true }, { name: "price", label: "Selling price (₹)", type: "money", required: true },
    { name: "gstRate", label: "GST %", type: "number", value: 12 }, { name: "hsn", label: "HSN code" }, { name: "lowStockAt", label: "Low stock alert at", type: "number", value: 10 },
    { name: "description", label: "Description", type: "textarea" },
    { name: "requiresRx", label: "Prescription required", type: "checkbox" }, { name: "onlineSale", label: "Can be sold online", type: "checkbox", value: true },
    { name: "active", label: "Visible in store", type: "checkbox", value: true },
  ];
}

export function Products() {
  return (
    <List title="Products" path="/admin/products" head={["", "SKU", "Name", "Price", "Stock", "Status", "Actions"]}
      actions={<Link href="/admin/products/new" className="btn">Add product</Link>}
      row={(p, reload) => [
        <div className="w-12"><ProductImage fileId={p.images[0]?.fileId} name={p.name} className="h-10" /></div>,
        p.sku, <>{p.name}{p.requiresRx && <span className="ml-1 text-xs text-amber-700">Rx</span>}</>, money(p.price),
        <span className={p.stock <= p.lowStockAt ? "font-bold text-red-600" : ""}>{p.stock}</span>, p.active ? "Active" : "Hidden",
        <div className="flex gap-1">
          <Link className="btn-alt" href={`/admin/products/${p.id}`}>Edit</Link>
          <Button className="btn-red" confirm={`Delete ${p.name}?`} done="Product removed" onClick={async () => { await api(`/admin/products/${p.id}`, "DELETE"); await reload(); }}>Delete</Button>
        </div>,
      ]} />
  );
}

export function ImageManager({ productId }: { productId: number }) {
  const load = useLoad(`/admin/products/${productId}`);
  const { busy, run } = useAction();
  const send = async (path: string, method: string, files: FileList | null) => {
    if (!files?.length) return;
    // One request per file, so several photos do not exceed the host's request limit.
    const list = [...files];
    await run(async () => {
      for (const f of list) {
        const body = new FormData();
        body.append("files", f);
        await api(path, method, body);
      }
    }, "Image saved");
    await load.reload();
  };
  const act = async (path: string, method: string) => { await api(path, method); await load.reload(); };
  return (
    <State load={load}>{(p) => (
      <div className="card">
        <h2 className="mb-2 font-semibold">Images — {p.name}</h2>
        <label className="text-sm">Add images (JPG, PNG, WEBP, max 4 MB each)
          <input type="file" aria-label="Add images" accept="image/jpeg,image/png,image/webp" multiple disabled={busy} onChange={(e) => { send(`/admin/products/${productId}/images`, "POST", e.target.files); e.target.value = ""; }} />
        </label>
        <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
          {p.images.map((im: any, i: number) => (
            <div key={im.id} className="rounded border p-2" data-testid="gallery-image">
              <ProductImage fileId={im.fileId} name={`${p.name} ${i + 1}`} />
              <p className="text-xs">{i === 0 ? "Main image" : `Image ${i + 1}`}</p>
              <label className="block text-xs text-blue-700">Replace<input type="file" accept="image/*" onChange={(e) => send(`/admin/images/${im.id}`, "PUT", e.target.files)} /></label>
              <div className="mt-1 flex gap-1">
                {i > 0 && <Button className="btn-alt" onClick={() => act(`/admin/images/${im.id}/primary`, "POST")}>Make main</Button>}
                <Button className="btn-red" confirm="Delete this image?" onClick={() => act(`/admin/images/${im.id}`, "DELETE")}>Delete</Button>
              </div>
            </div>
          ))}
        </div>
      </div>
    )}</State>
  );
}

const SIZE_FIELDS: Field[] = [
  { name: "size", label: "Size (for example 200 ml)", required: true },
  { name: "mrp", label: "Size MRP (₹)", type: "money", required: true }, { name: "price", label: "Size selling price (₹)", type: "money", required: true },
  { name: "quantity", label: "Stock to add", type: "number" }, { name: "batchNo", label: "Batch number for this stock" }, { name: "expiry", label: "Expiry date for this stock", type: "date" },
  { name: "active", label: "Size available to customers", type: "checkbox", value: true },
];

export function PackSizes({ productId }: { productId: number }) {
  const load = useLoad<any[]>(`/admin/products/${productId}/sizes`);
  const [editing, setEditing] = useState<any>();
  return (
    <section className="card mt-4" aria-label="Pack sizes">
      <h2 className="font-semibold">Pack sizes (variants)</h2>
      <p className="mb-2 text-sm text-slate-500">The Pack size, MRP and price above are the first size; its stock is added through Inventory or Purchases as before. Add the other sizes here. To reduce any stock, use Inventory.</p>
      <State load={load}>{(rows) => <Table head={["Size", "MRP", "Price", "Stock", "Status", "Actions"]} empty="No other sizes yet." rows={rows.map((s: any) => [
        s.packSize, money(s.mrp), money(s.price), s.stock, s.active ? "Available" : "Hidden",
        <div key={s.id} className="flex gap-1">
          <button type="button" className="btn-alt" onClick={() => setEditing(s)}>Edit size</button>
          <Button className="btn-red" confirm={`Delete size ${s.packSize}?`} done="Size removed" onClick={async () => { await api(`/admin/products/${s.id}`, "DELETE"); setEditing(undefined); await load.reload(); }}>Delete size</Button>
        </div>,
      ])} />}</State>
      <h3 className="mb-2 mt-3 text-sm font-semibold">{editing ? `Edit size ${editing.packSize}` : "Add a size"}</h3>
      <Form key={editing?.id ?? "new"} reset={!editing} fields={SIZE_FIELDS} initial={editing && { ...editing, size: editing.packSize, quantity: "" }}
        submit={editing ? "Update size" : "Add size"} onCancel={editing ? () => setEditing(undefined) : undefined}
        onSubmit={async (v) => { await api(editing ? `/admin/sizes/${editing.id}` : `/admin/products/${productId}/sizes`, editing ? "PUT" : "POST", v); setEditing(undefined); await load.reload(); }} />
    </section>
  );
}

export function RelatedPicker({ productId }: { productId: number }) {
  const load = useLoad<any[]>(`/admin/products/${productId}/related`);
  const [q, setQ] = useState("");
  const found = useLoad(q.trim().length > 1 ? `/admin/products?q=${encodeURIComponent(q.trim())}` : null);
  const { busy, run } = useAction();
  const save = (ids: number[]) => run(async () => { await api(`/admin/products/${productId}/related`, "PUT", { relatedIds: ids }); await load.reload(); }, "Saved");
  const ids = (load.data ?? []).map((p) => p.id);
  return (
    <section className="card mt-4" aria-label="Related products">
      <h2 className="font-semibold">Related products</h2>
      <p className="mb-2 text-sm text-slate-500">Shown under “You may also like”, before other products of the same category. Only products in stock are shown.</p>
      <ul className="mb-2 space-y-1 text-sm">{load.data?.map((p) => <li key={p.id} className="flex items-center justify-between gap-2">{p.name}<button type="button" className="btn-alt" disabled={busy} onClick={() => save(ids.filter((x) => x !== p.id))}>Remove</button></li>)}</ul>
      <label className="text-sm">Find a product to add<input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type a name or SKU" /></label>
      {q.trim().length > 1 && <ul className="mt-2 space-y-1 text-sm">{found.data?.rows.filter((p: any) => p.id !== productId && !p.parentId && !ids.includes(p.id)).slice(0, 8).map((p: any) => <li key={p.id} className="flex items-center justify-between gap-2">{p.name}<button type="button" className="btn-alt" disabled={busy} onClick={async () => { if (await save([...ids, p.id])) setQ(""); }}>Add</button></li>)}</ul>}
    </section>
  );
}

export function ProductEditor({ id, onSaved, onCancel }: { id?: number; onSaved: (p: any) => void; onCancel: () => void }) {
  const categories = useLoad("/admin/categories");
  const product = useLoad(id ? `/admin/products/${id}` : null);
  if (!categories.data || (id && !product.data)) return <p>{categories.error ?? product.error ?? "Loading…"}</p>;
  return (
    <>
      <Title>{id ? "Edit Product" : "Add Product"}</Title>
      <div className="card mb-4">
        <Form fields={productFields(categories.data.rows)} initial={product.data} submit={id ? "Update product" : "Save product"} onCancel={onCancel}
          onSubmit={async (v) => onSaved(await api(id ? `/admin/products/${id}` : "/admin/products", id ? "PUT" : "POST", v))} />
      </div>
      {id && <ImageManager productId={id} />}
      {id && (product.data.parentId
        ? <p className="card mt-4 text-sm">This is a pack size. Name, description, offer and prescription rule come from the <Link className="text-blue-700" href={`/admin/products/${product.data.parentId}`}>main product</Link>.</p>
        : <><PackSizes productId={id} /><RelatedPicker productId={id} /></>)}
    </>
  );
}
