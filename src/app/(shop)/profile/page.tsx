"use client";
import Link from "next/link";
import { Customer } from "@/components/account";
import { api, Form, Title, useApp } from "@/components/ui";

function Profile() {
  const { user, reload } = useApp();
  return (
    <div className="card">
      <p className="mb-3 text-sm">Mobile: {user!.phone}</p>
      <Form fields={[{ name: "name", label: "Name", required: true }, { name: "email", label: "Email", type: "email" }]} initial={user!} submit="Update profile" onSubmit={async (v) => { await api("/me", "PUT", v); await reload(); }} />
      <div className="mt-3 flex gap-2"><Link className="btn-alt" href="/addresses">My addresses</Link><Link className="btn-alt" href="/orders">My orders</Link></div>
    </div>
  );
}
export default function Page() { return <><Title>My Profile</Title><Customer><Profile /></Customer></>; }
