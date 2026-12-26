"use client";
import Link from "next/link";
import { State, Title, useLoad } from "@/components/ui";

export default function Categories() {
  return (
    <>
      <Title>Categories</Title>
      <State load={useLoad("/categories")}>{(rows) => (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {rows.map((c: any) => <Link key={c.id} href={`/medicines?category=${c.id}`} className="card hover:border-blue-500"><b>{c.name}</b><p className="text-sm text-slate-500">{c.description}</p><p className="text-sm">{c._count.products} products</p></Link>)}
          {!rows.length && <p className="card">No categories yet.</p>}
        </div>
      )}</State>
    </>
  );
}
