"use client";
import { useRouter } from "next/navigation";
import { api, Form, useApp } from "@/components/ui";

export default function AdminLogin() {
  const router = useRouter();
  const { reload } = useApp();
  return (
    <main className="card mx-auto mt-16 max-w-sm">
      <h1 className="mb-3 text-xl font-bold">Staff login</h1>
      <Form fields={[{ name: "email", label: "Email", type: "email", required: true }, { name: "password", label: "Password", type: "password", required: true }]} submit="Login" done="Welcome"
        onSubmit={async (v) => { await api("/auth/admin/login", "POST", v); await reload(); router.push("/admin"); }} />
    </main>
  );
}
