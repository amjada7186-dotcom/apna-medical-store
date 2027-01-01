"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useRef, useState } from "react";
import { ADDRESS_FIELDS, Customer } from "@/components/account";
import { DeliveryOption, useLocalDelivery } from "@/components/local-delivery";
import { api, Button, Form, money, State, Title, useLoad } from "@/components/ui";

function Checkout() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [address, setAddress] = useState<number>();
  const [pay, setPay] = useState("COD");
  const [rx, setRx] = useState<number>();
  const params = useSearchParams();
  const buyNow = params.get("buy") ? { productId: Number(params.get("buy")), quantity: Number(params.get("qty")) || 1 } : undefined;
  const coupon = code ? `coupon=${encodeURIComponent(code)}` : "";
  const cart = useLoad(buyNow ? `/buy-now?productId=${buyNow.productId}&quantity=${buyNow.quantity}&${coupon}` : `/cart${coupon && `?${coupon}`}`);
  const addresses = useLoad("/addresses");
  const prescriptions = useLoad("/prescriptions");
  const store = useLoad("/store").data;
  const local = useLocalDelivery(address);
  const key = useRef(crypto.randomUUID()); // the same key on retry can never create a second order
  return (
    <State load={cart.error ? { ...cart, error: undefined, data: cart.data } : cart}>{(c) => !c.items.length ? <p className="card">{buyNow ? "This product is not available." : "Your cart is empty."}</p> : (
      <div className="space-y-4">
        <section className="card">
          <h2 className="mb-2 font-semibold">1. Delivery address</h2>
          {addresses.data?.map((a: any) => <label key={a.id} className="mb-1 flex gap-2 text-sm"><input type="radio" name="address" checked={address === a.id} onChange={() => setAddress(a.id)} />{a.name}, {a.line1}, {a.city} {a.pincode}</label>)}
          <details open={addresses.data?.length === 0}><summary className="cursor-pointer text-sm text-blue-700">Add a new address</summary>
            <Form fields={ADDRESS_FIELDS} reset submit="Save address" onSubmit={async (v) => { const a = await api("/addresses", "POST", v); await addresses.reload(); setAddress(a.id); }} />
          </details>
        </section>
        <DeliveryOption local={local} />
        {c.items.some((i: any) => i.product.requiresRx) && (
          <section className="card">
            <h2 className="mb-2 font-semibold">Prescription (required)</h2>
            {prescriptions.data?.filter((p: any) => p.status !== "REJECTED").map((p: any) => <label key={p.id} className="mb-1 flex gap-2 text-sm"><input type="radio" name="rx" checked={rx === p.id} onChange={() => setRx(p.id)} />Prescription #{p.id} ({p.status.toLowerCase()})</label>)}
            <Link href="/prescriptions?for=checkout" className="text-sm text-blue-700">Upload a prescription</Link>
          </section>
        )}
        <section className="card">
          <h2 className="mb-2 font-semibold">2. Payment</h2>
          {store?.codEnabled && <label className="mr-4"><input type="radio" name="pay" checked={pay === "COD"} onChange={() => setPay("COD")} /> Cash on delivery</label>}
          {store?.upiEnabled && <label><input type="radio" name="pay" checked={pay === "UPI"} onChange={() => setPay("UPI")} /> UPI QR</label>}
        </section>
        <section className="card space-y-2">
          <h2 className="font-semibold">3. Review</h2>
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); setCode(String(new FormData(e.currentTarget).get("coupon")).trim()); }}>
            <input name="coupon" placeholder="Coupon code" aria-label="Coupon code" /><button className="btn-alt">Apply</button>
            {code && <button type="button" className="btn-red" onClick={() => setCode("")}>Remove</button>}
          </form>
          {cart.error && <p className="text-sm text-red-600">{cart.error}</p>}
          {c.items.map((i: any) => <p key={i.productId} className="flex justify-between text-sm"><span>{i.product.name} × {i.quantity}</span>{money(i.product.price * i.quantity)}</p>)}
          <p className="flex justify-between">Discount <span>−{money(c.discount)}</span></p>
          <p className="flex justify-between">Delivery <span>{money(c.deliveryFee)}</span></p>
          <p className="flex justify-between text-lg font-bold">Total <span>{money(c.total)}</span></p>
          <Button className="btn w-full" disabled={!address || !!cart.error || local.checking} onClick={async () => {
            const o = await api("/orders", "POST", { addressId: address, paymentMethod: pay, couponCode: code || undefined, prescriptionId: rx, idempotencyKey: key.current, buyNow, ...local.order });
            router.push(`/orders/${o.id}`);
          }}>Place order</Button>
          {!address && <p className="text-sm text-slate-500">Select a delivery address to continue.</p>}
        </section>
      </div>
    )}</State>
  );
}
export default function Page() { return <><Title>Checkout</Title><Customer><Checkout /></Customer></>; }
