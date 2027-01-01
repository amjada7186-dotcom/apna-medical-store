"use client";
import Link from "next/link";
import { Grid, ProductCard } from "@/components/shop";
import { State, Title, useLoad } from "@/components/ui";

export default function Home() {
  const store = useLoad("/store").data;
  const categories = useLoad("/categories");
  const latest = useLoad("/products?sort=new");
  return (
    <>
      <section className="rounded-2xl bg-gradient-to-r from-blue-700 to-sky-500 p-6 text-white">
        <h1 className="text-2xl font-bold">{store?.banner || "Medicines and healthcare, delivered to your door"}</h1>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link href="/medicines" className="rounded-lg bg-white px-4 py-2 font-semibold text-blue-700">Shop medicines</Link>
          <Link href="/prescriptions" className="rounded-lg border border-white px-4 py-2 font-semibold">Upload prescription</Link>
          <Link href="/prescriptions" className="self-center rounded-lg bg-white/15 px-3 py-1.5 text-sm font-semibold">अपना पर्चा अपलोड करें</Link>
        </div>
      </section>
      <div className="mt-6">
        <Title>Categories</Title>
        <State load={categories}>{(rows) => <div className="flex flex-wrap gap-2">{rows.map((c: any) => <Link key={c.id} href={`/medicines?category=${c.id}`} className="btn-alt">{c.name}</Link>)}{!rows.length && <p className="text-slate-500">No categories yet.</p>}</div>}</State>
      </div>
      <div className="mt-6">
        <Title actions={<Link href="/medicines" className="btn-alt">View all</Link>}>New arrivals</Title>
        <State load={latest}>{(d) => d.rows.length ? <Grid>{d.rows.slice(0, 8).map((p: any) => <ProductCard key={p.id} p={p} />)}</Grid> : <p className="card">No products yet.</p>}</State>
      </div>
    </>
  );
}
