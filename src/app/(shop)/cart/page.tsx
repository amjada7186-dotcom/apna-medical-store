"use client";
import Link from "next/link";
import { useState } from "react";
import { Customer } from "@/components/account";
import { ProductImage } from "@/components/shop";
import { api, Button, money, State, Title, useLoad } from "@/components/ui";

function Cart() {
  const load = useLoad("/cart");
  const set = async (productId: number, quantity: number) => { await api("/cart", "PUT", { productId, quantity }); await load.reload(); };
  return (
    <State load={load}>{(c) => !c.items.length ? <div className="card">Your cart is empty. <Link href="/medicines" className="text-blue-700">Browse medicines</Link></div> : (
      <div className="grid gap-4 md:grid-cols-[1fr_18rem]">
        <div className="space-y-2">
          {c.items.map((i: any) => (
            <div key={i.productId} className="card flex flex-wrap items-center gap-3">
              <div className="w-16"><ProductImage fileId={i.product.images[0]?.fileId} name={i.product.name} className="h-14" /></div>
              <div className="min-w-32 flex-1"><Link href={`/product/${i.productId}`} className="font-semibold">{i.product.name}</Link><p className="text-sm">{money(i.product.price)}</p>{i.quantity > i.stock && <p className="text-sm text-red-600">Only {i.stock} left</p>}</div>
              <div className="flex items-center gap-2">
                <Button className="btn-alt" onClick={() => set(i.productId, i.quantity - 1)}>−</Button>
                <span data-testid="qty">{i.quantity}</span>
                <Button className="btn-alt" disabled={i.quantity >= i.stock} onClick={() => set(i.productId, i.quantity + 1)}>+</Button>
                <Button className="btn-red" onClick={() => set(i.productId, 0)}>Remove</Button>
              </div>
            </div>
          ))}
        </div>
        <div className="card h-fit space-y-2">
          <p className="flex justify-between">Subtotal <b>{money(c.subtotal)}</b></p>
          <p className="flex justify-between">Delivery <b>{money(c.deliveryFee)}</b></p>
          <p className="flex justify-between text-lg">Total <b>{money(c.total)}</b></p>
          <Link href="/checkout" className="btn w-full">Checkout</Link>
        </div>
      </div>
    )}</State>
  );
}
export default function Page() { return <><Title>Cart</Title><Customer><Cart /></Customer></>; }
