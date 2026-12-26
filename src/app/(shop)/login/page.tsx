"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, Form, useApp } from "@/components/ui";

export default function Login() {
  const [phone, setPhone] = useState("");
  const [devCode, setDevCode] = useState("");
  const { reload } = useApp();
  const router = useRouter();
  return (
    <div className="card mx-auto max-w-sm">
      <h1 className="mb-3 text-xl font-bold">Login with mobile OTP</h1>
      {!phone ? (
        <Form key="phone" fields={[{ name: "phone", label: "Mobile number", type: "tel", required: true }]} submit="Send OTP" done="OTP sent"
          onSubmit={async (v) => { const r = await api("/auth/otp/send", "POST", v); setDevCode(r.devCode ?? ""); setPhone(v.phone); }} />
      ) : (
        <>
          {devCode && <p className="mb-3 rounded bg-amber-100 p-2 text-sm">Test mode (no SMS is sent). Your OTP is <b data-testid="dev-otp">{devCode}</b></p>}
          <Form key="code" fields={[{ name: "code", label: `OTP sent to ${phone}`, required: true }]} submit="Verify and login" done="Welcome" onCancel={() => setPhone("")}
            onSubmit={async (v) => { await api("/auth/otp/verify", "POST", { phone, code: v.code }); await reload(); router.push("/"); }} />
        </>
      )}
      <Link href="/admin/login" className="mt-4 block text-sm text-blue-700">Staff login</Link>
    </div>
  );
}
