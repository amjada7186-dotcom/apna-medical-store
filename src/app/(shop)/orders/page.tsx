"use client";
import Link from "next/link";
import { useState } from "react";
import { Customer } from "@/components/account";
import { RxHistory } from "@/components/rx";
import { date, label, money, Pager, State, Table, Title, useLoad } from "@/components/ui";

function Orders() {
  const [n, setN] = useState(1);
  const load = useLoad(`/orders?page=${n}`);
  return (
    <State load={load}>{(d) => (
      <>
        <Table head={["Order", "Date", "Items", "Total", "Status", ""]} empty="You have not ordered yet."
          rows={d.rows.map((o: any) => [`#${o.id}`, date(o.createdAt), o.items.map((i: any) => i.name).join(", "), money(o.total), label(o.status), <Link className="btn-alt whitespace-nowrap" href={`/orders/${o.id}`}>Track</Link>])} />
        <Pager page={n} total={d.total} size={d.pageSize} onPage={setN} />
      </>
    )}</State>
  );
}
export default function Page() { return <><Title>My Orders</Title><Customer><Orders /><RxHistory /></Customer></>; }
