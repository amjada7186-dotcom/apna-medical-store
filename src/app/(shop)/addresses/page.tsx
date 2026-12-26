"use client";
import { useState } from "react";
import { ADDRESS_FIELDS, Customer } from "@/components/account";
import { api, Button, Form, State, Title, useLoad } from "@/components/ui";

function Addresses() {
  const load = useLoad("/addresses");
  const [edit, setEdit] = useState<any>({});
  return (
    <>
      <div className="card mb-4">
        <h2 className="mb-2 font-semibold">{edit.id ? "Edit address" : "Add address"}</h2>
        <Form key={edit.id ?? "new"} fields={ADDRESS_FIELDS} initial={edit} reset submit="Save address" onCancel={edit.id ? () => setEdit({}) : undefined}
          onSubmit={async (v) => { await api(edit.id ? `/addresses/${edit.id}` : "/addresses", edit.id ? "PUT" : "POST", v); setEdit({}); await load.reload(); }} />
      </div>
      <State load={load}>{(rows) => <div className="grid gap-3 md:grid-cols-2">{rows.map((a: any) => (
        <div key={a.id} className="card">
          <b>{a.name}</b> · {a.phone}
          <p className="text-sm">{[a.line1, a.line2, a.city, a.state, a.pincode].filter(Boolean).join(", ")}</p>
          <div className="mt-2 flex gap-2">
            <button className="btn-alt" onClick={() => { setEdit(a); window.scrollTo(0, 0); }}>Edit</button>
            <Button className="btn-red" confirm="Delete this address?" done="Deleted" onClick={async () => { await api(`/addresses/${a.id}`, "DELETE"); await load.reload(); }}>Delete</Button>
          </div>
        </div>
      ))}</div>}</State>
    </>
  );
}
export default function Page() { return <><Title>My Addresses</Title><Customer><Addresses /></Customer></>; }
