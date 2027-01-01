"use client";
import { useParams } from "next/navigation";
import { useState } from "react";
import { AddToCart, BuyNow, ProductImage, useRequireLogin } from "@/components/shop";
import { api, Button, money, State, useApp, useLoad } from "@/components/ui";

export default function Product() {
  const { id } = useParams();
  const load = useLoad(`/products/${id}`);
  const [image, setImage] = useState(0);
  const [qty, setQty] = useState(1);
  const login = useRequireLogin();
  const { toast } = useApp();
  return (
    <State load={load}>{(p) => (
      <div className="card grid gap-6 md:grid-cols-2">
        <div>
          <ProductImage fileId={p.images[image]?.fileId} name={p.name} className="h-72" />
          <div className="mt-2 flex gap-2 overflow-x-auto">{p.images.length > 1 && p.images.map((im: any, i: number) => <button key={im.id} aria-label={`Image ${i + 1}`} onClick={() => setImage(i)} className={`w-16 shrink-0 rounded border ${i === image ? "border-blue-700" : ""}`}><ProductImage fileId={im.fileId} name="" className="h-14" /></button>)}</div>
        </div>
        <div className="space-y-3">
          <h1 className="text-2xl font-bold">{p.name}</h1>
          <p className="text-2xl"><b>{money(p.price)}</b> <s className="text-base text-slate-400">{money(p.mrp)}</s></p>
          {p.requiresRx && <p className="rounded bg-amber-100 p-2 text-sm">A valid prescription approved by our pharmacist is required.</p>}
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            {[["Brand", p.brand], ["Composition", p.composition], ["Manufacturer", p.manufacturer], ["Pack size", p.packSize], ["Category", p.category?.name]].filter(([, v]) => v).map(([k, v]) => <div key={k} className="contents"><dt className="text-slate-500">{k}</dt><dd>{v}</dd></div>)}
          </dl>
          <p className="whitespace-pre-line text-sm">{p.description}</p>
          <div className="flex flex-wrap items-center gap-2">
            {p.stock > 0 && p.onlineSale && <label className="text-sm">Qty <select aria-label="Quantity" className="!w-20" value={qty} onChange={(e) => setQty(Number(e.target.value))}>{Array.from({ length: Math.min(10, p.stock) }, (_, i) => <option key={i}>{i + 1}</option>)}</select></label>}
            <AddToCart p={p} quantity={qty} />
            <BuyNow p={p} quantity={qty} />
            <Button className="btn-alt" onClick={async () => { if (!login()) return; await api("/wishlist", "PUT", { productId: p.id, saved: true }); toast("Saved to wishlist"); }}>♡ Wishlist</Button>
          </div>
        </div>
      </div>
    )}</State>
  );
}
