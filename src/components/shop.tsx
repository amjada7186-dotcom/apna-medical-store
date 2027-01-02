"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, Button, money, useApp } from "./ui";

export function ProductImage({ fileId, name, className = "h-32" }: { fileId?: number; name: string; className?: string }) {
  return fileId
    ? <img src={`/api/files/${fileId}`} alt={name} className={`w-full object-contain ${className}`} />
    : <div className={`flex w-full items-center justify-center rounded bg-blue-50 text-3xl text-blue-300 ${className}`}>✚</div>;
}

/** Sends guests to login before actions that need an account. */
export function useRequireLogin() {
  const { user } = useApp();
  const router = useRouter();
  return () => {
    if (user?.role === "CUSTOMER") return true;
    router.push("/login");
    return false;
  };
}

export function AddToCart({ p, quantity = 1 }: { p: { id: number; stock: number; onlineSale: boolean }; quantity?: number }) {
  const login = useRequireLogin();
  const { toast } = useApp();
  if (!p.onlineSale) return <span className="text-sm text-amber-700">Available at store only</span>;
  if (!p.stock) return <span className="text-sm text-red-600">Out of stock</span>;
  return <Button onClick={async () => { if (!login()) return; await api("/cart", "PUT", { productId: p.id, quantity }); toast("Added to cart"); }}>Add to cart</Button>;
}

/** Opens checkout for this product only. The cart is not touched and no order is created here. */
export function BuyNow({ p, quantity = 1 }: { p: { id: number; stock: number; onlineSale: boolean }; quantity?: number }) {
  const login = useRequireLogin();
  const router = useRouter();
  if (!p.onlineSale || !p.stock) return null;
  return <button type="button" className="btn-alt" onClick={() => { if (login()) router.push(`/checkout?buy=${p.id}&qty=${quantity}`); }}>Buy Now</button>;
}

export function ProductCard({ p }: { p: any }) {
  const off = Math.round((1 - p.price / p.mrp) * 100);
  return (
    <div className="card flex flex-col gap-2" data-testid="product-card">
      <Link href={`/product/${p.id}`}>
        <ProductImage fileId={p.images[0]?.fileId} name={p.name} />
        <h3 className="mt-2 line-clamp-2 font-semibold">{p.name}</h3>
      </Link>
      <p className="text-xs text-slate-500">{p.brand} {p.packSize}</p>
      {p.requiresRx && <span className="w-fit rounded bg-amber-100 px-2 text-xs text-amber-800">Prescription required</span>}
      <p className="mt-auto"><b>{money(p.price)}</b>{off > 0 && <><s className="ml-2 text-sm text-slate-400">{money(p.mrp)}</s><span className="ml-2 text-sm text-green-700">{off}% off</span></>}</p>
      {p.offer && <p className="w-fit rounded bg-green-100 px-2 text-xs text-green-800">{p.offer}</p>}
      {p.sizeCount > 0 && <Link href={`/product/${p.id}`} className="text-xs text-blue-700">{p.sizeCount} pack sizes — choose size</Link>}
      <div className="flex flex-wrap items-center gap-2 *:flex-1 *:whitespace-nowrap">{!p.stock && p.otherSizeInStock ? <Link href={`/product/${p.id}`} className="btn-alt text-center">Choose size</Link> : <><AddToCart p={p} /><BuyNow p={p} /></>}</div>
    </div>
  );
}

export const Grid = ({ children }: { children: React.ReactNode }) => <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">{children}</div>;
