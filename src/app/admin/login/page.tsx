"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, Form, useApp } from "@/components/ui";

export default function AdminLogin() {
  const router = useRouter();
  const { reload } = useApp();
  return (
    <main className="card mx-auto mt-16 max-w-sm">
      {/* A fixed target: going "back" after a staff logout would only bounce to this screen again. */}
      <Link href="/" className="btn-alt mb-3 gap-1"><span aria-hidden>←</span> Back</Link>
      <h1 className="mb-3 text-xl font-bold">Staff login</h1>
      <Form fields={[{ name: "email", label: "Email", type: "email", required: true }, { name: "password", label: "Password", type: "password", required: true }]} submit="Login" done="Welcome"
        onSubmit={async (v) => { await api("/auth/admin/login", "POST", v); await reload(); router.push("/admin"); }} />
    </main>
  );
}
