"use client";
import { Customer } from "@/components/account";
import { Grid, ProductCard } from "@/components/shop";
import { api, Button, State, Title, useLoad } from "@/components/ui";

function Wishlist() {
  const load = useLoad("/wishlist");
  return (
    <State load={load}>{(rows) => rows.length ? (
      <Grid>{rows.map((p: any) => <div key={p.id} className="space-y-1"><ProductCard p={p} /><Button className="btn-red w-full" done="Removed" onClick={async () => { await api("/wishlist", "PUT", { productId: p.id, saved: false }); await load.reload(); }}>Remove</Button></div>)}</Grid>
    ) : <p className="card">Your wishlist is empty.</p>}</State>
  );
}
export default function Page() { return <><Title>Wishlist</Title><Customer><Wishlist /></Customer></>; }
