"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { Grid, ProductCard } from "@/components/shop";
import { Pager, State, Title, useLoad } from "@/components/ui";

function List() {
  const params = useSearchParams(), router = useRouter();
  const load = useLoad(`/products?${params}`);
  const categories = useLoad("/categories").data ?? [];
  const set = (key: string, value: string) => {
    const p = new URLSearchParams(params);
    value ? p.set(key, value) : p.delete(key);
    if (key !== "page") p.delete("page");
    router.replace(`/medicines?${p}`);
  };
  const select = (key: string, name: string, options: [string, string][]) => (
    <select aria-label={name} value={params.get(key) ?? ""} onChange={(e) => set(key, e.target.value)}>
      {options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
    </select>
  );
  return (
    <>
      <Title actions={<><button className="btn-alt" onClick={load.reload}>Refresh</button><button className="btn-alt" onClick={() => router.replace("/medicines")}>Clear filters</button></>}>
        {params.get("q") ? `Search: ${params.get("q")}` : "All Medicines"}
      </Title>
      <div className="mb-4 grid grid-cols-2 gap-2 md:grid-cols-4">
        {select("category", "Category", [["", "All categories"], ...categories.map((c: any) => [String(c.id), c.name] as [string, string])])}
        {select("rx", "Prescription", [["", "All types"], ["no", "No prescription"], ["yes", "Prescription only"]])}
        {select("inStock", "Availability", [["", "Any stock"], ["yes", "In stock"]])}
        {select("sort", "Sort", [["", "Name A–Z"], ["priceAsc", "Price: low to high"], ["priceDesc", "Price: high to low"], ["new", "Newest"]])}
      </div>
      <State load={load}>{(d) => (
        <>
          {d.rows.length ? <Grid>{d.rows.map((p: any) => <ProductCard key={p.id} p={p} />)}</Grid> : <p className="card">No medicines match your search.</p>}
          <Pager page={Number(params.get("page") ?? 1)} total={d.total} size={d.pageSize} onPage={(n) => set("page", String(n))} />
        </>
      )}</State>
    </>
  );
}
export default function Medicines() { return <Suspense><List /></Suspense>; }
