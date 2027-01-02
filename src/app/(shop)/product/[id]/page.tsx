"use client";
import { useParams } from "next/navigation";
import { useState } from "react";
import { PinCheck, Related } from "@/components/product-extras";
import { AddToCart, BuyNow, ProductImage, useRequireLogin } from "@/components/shop";
import { api, Button, money, State, useApp, useLoad } from "@/components/ui";

function Detail({ data }: { data: any }) {
  const [picked, setPicked] = useState<number>(data.id);
  const p = data.sizes.find((s: any) => s.id === picked) ?? data;
  const [image, setImage] = useState(0);
  const [qty, setQty] = useState(1);
  const login = useRequireLogin();
  const { toast } = useApp();
  const off = Math.round((1 - p.price / p.mrp) * 100);
  return (
    <>
      <div className="card grid gap-6 md:grid-cols-2">
        <div>
          <ProductImage fileId={p.images[image]?.fileId} name={p.name} className="h-72" />
          <div className="mt-2 flex gap-2 overflow-x-auto">{p.images.length > 1 && p.images.map((im: any, i: number) => <button key={im.id} aria-label={`Image ${i + 1}`} onClick={() => setImage(i)} className={`w-16 shrink-0 rounded border ${i === image ? "border-blue-700" : ""}`}><ProductImage fileId={im.fileId} name="" className="h-14" /></button>)}</div>
        </div>
        <div className="space-y-3">
          <h1 className="text-2xl font-bold">{p.name}</h1>
          <p className="text-2xl" data-testid="price"><b>{money(p.price)}</b> <s className="text-base text-slate-400">{money(p.mrp)}</s>{off > 0 && <span className="ml-2 text-base text-green-700">{off}% off</span>}</p>
          {p.offer && <p className="rounded bg-green-100 p-2 text-sm text-green-800">{p.offer}</p>}
          {data.sizes.length > 0 && <div>
            <p className="mb-1 text-sm font-medium">Pack size</p>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Pack size">
              {data.sizes.map((s: any) => <button key={s.id} type="button" aria-pressed={s.id === p.id} className={s.id === p.id ? "btn" : "btn-alt"} onClick={() => { setPicked(s.id); setQty(1); setImage(0); }}>{s.packSize}</button>)}
            </div>
          </div>}
          <p className={`text-sm font-semibold ${p.stock > 0 ? "text-green-700" : "text-red-600"}`} data-testid="stock">{p.stock > 0 ? `In stock: ${p.stock} available` : "Out of stock"}</p>
          {p.requiresRx && <p className="rounded bg-amber-100 p-2 text-sm">A valid prescription approved by our pharmacist is required.</p>}
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            {[["Brand", p.brand], ["Composition", p.composition], ["Strength", p.strength], ["Manufacturer", p.manufacturer], ["Pack size", p.packSize], ["Category", data.category?.name]].filter(([, v]) => v).map(([k, v]) => <div key={k} className="contents"><dt className="text-slate-500">{k}</dt><dd>{v}</dd></div>)}
          </dl>
          <p className="whitespace-pre-line text-sm">{p.description}</p>
          <div className="flex flex-wrap items-center gap-2">
            {p.stock > 0 && p.onlineSale && <label className="text-sm">Qty <select aria-label="Quantity" className="!w-20" value={qty} onChange={(e) => setQty(Number(e.target.value))}>{Array.from({ length: Math.min(10, p.stock) }, (_, i) => <option key={i}>{i + 1}</option>)}</select></label>}
            <AddToCart key={`add-${p.id}`} p={p} quantity={qty} />
            <BuyNow p={p} quantity={qty} />
            <Button className="btn-alt" onClick={async () => { if (!login()) return; await api("/wishlist", "PUT", { productId: data.mainId, saved: true }); toast("Saved to wishlist"); }}>♡ Wishlist</Button>
          </div>
          <PinCheck />
        </div>
      </div>
      <Related key={data.mainId} id={data.mainId} />
    </>
  );
}

export default function Product() {
  const { id } = useParams();
  const load = useLoad(`/products/${id}`);
  // Moving to another product must not keep the previous one's chosen size on screen.
  return <State load={load.path === `/products/${id}` ? load : { ...load, data: undefined }}>{(p) => <Detail key={p.id} data={p} />}</State>;
}
