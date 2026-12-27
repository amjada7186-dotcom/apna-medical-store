"use client";
import Link from "next/link";
import { ProductImage } from "../shop";
import { api, Button, Field, Form, money, State, Title, useAction, useLoad } from "../ui";
import { List } from "./list";

export function productFields(categories: any[]): Field[] {
  return [
    { name: "sku", label: "SKU", required: true }, { name: "name", label: "Name", required: true }, { name: "barcode", label: "Barcode" },
    { name: "categoryId", label: "Category", type: "select", options: categories.map((c) => [c.id, c.name]) },
    { name: "brand", label: "Brand" }, { name: "composition", label: "Composition" }, { name: "manufacturer", label: "Manufacturer" }, { name: "packSize", label: "Pack size" },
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
    </>
  );
}
