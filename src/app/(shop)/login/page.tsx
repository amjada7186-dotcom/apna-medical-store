"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, Form, useApp, useLoad } from "@/components/ui";
import { BagArt, CareArt, DeliveryArt, HeroArt, MedicineArt, RxArt } from "./art";

const BENEFITS = [
  { Art: DeliveryArt, title: "Home delivery", text: "Order online and receive it at your door." },
  { Art: MedicineArt, title: "Affordable medicines", text: "Compare our price with the MRP on every product." },
  { Art: RxArt, title: "Prescription upload", text: "Send a photo or PDF for the pharmacist to check." },
];
const AISLES = [
  { Art: MedicineArt, name: "Medicines" },
  { Art: CareArt, name: "Healthcare" },
  { Art: BagArt, name: "Pharmacy shopping" },
];

export default function Login() {
  const [phone, setPhone] = useState("");
  const [devCode, setDevCode] = useState("");
  const { reload } = useApp();
  const router = useRouter();
  const store = useLoad("/store").data;
  const name: string = store?.storeName ?? "Apna Medical Store";
  const offers = [
    { tag: "SAVINGS", title: "Save on MRP", text: "Discounted items show the % off next to the price.", style: "from-emerald-600 to-teal-500" },
    ...(store ? [{ tag: "DELIVERY", title: store.freeDeliveryAbove > 0 ? `Free delivery above ₹${(store.freeDeliveryAbove / 100).toLocaleString("en-IN")}` : "Free home delivery", text: "Applied to your order total at checkout.", style: "from-amber-500 to-orange-500" }] : []),
    { tag: "COUPONS", title: "Have a coupon?", text: "Enter the code at checkout to get your discount.", style: "from-indigo-600 to-blue-500" },
  ];

  return (
    <div className="space-y-5">
      {/* Goes to the previous page, or home when this screen was opened directly. */}
      <button type="button" className="btn-alt gap-1" onClick={() => (window.history.length > 1 ? router.back() : router.push("/"))}>
        <span aria-hidden>←</span> Back
      </button>

      <div className="grid gap-5 lg:grid-cols-[1.15fr_1fr] lg:items-start">
        {/* First in the page so phones show the form without scrolling; on wide screens it sits on the right. */}
        <section aria-labelledby="login-title" className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xl shadow-blue-900/10 sm:p-8 lg:order-2">
          <div className="mb-5 flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icon.svg" alt={`${name} logo`} width={52} height={52} />
            <div>
              <p className="text-lg font-extrabold leading-tight text-blue-800">{name}</p>
              <p className="text-xs font-medium text-emerald-700">Your neighbourhood pharmacy, online</p>
            </div>
          </div>
          <h1 id="login-title" className="text-2xl font-extrabold text-slate-900">Login or sign up</h1>
          <p className="mb-5 mt-1 text-sm text-slate-500">{phone ? "Enter the 6-digit code to continue." : "Use your mobile number. New customers get an account automatically."}</p>
          <div className="[&_.btn]:flex-1 [&_.btn]:!rounded-xl [&_.btn]:!py-3 [&_.btn]:!text-base [&_form]:!grid-cols-1 [&_form>div]:!col-span-1 [&_input]:mt-1 [&_input]:!rounded-xl [&_input]:!py-3">
            {!phone ? (
              <Form key="phone" fields={[{ name: "phone", label: "Mobile number", type: "tel", required: true }]} submit="Send OTP" done="OTP sent"
                onSubmit={async (v) => { const r = await api("/auth/otp/send", "POST", v); setDevCode(r.devCode ?? ""); setPhone(v.phone); }} />
            ) : (
              <>
                {devCode && <p className="mb-3 rounded-xl bg-amber-100 p-3 text-sm">Test mode (no SMS is sent). Your OTP is <b data-testid="dev-otp">{devCode}</b></p>}
                <Form key="code" fields={[{ name: "code", label: `OTP sent to ${phone}`, required: true }]} submit="Verify and login" done="Welcome" onCancel={() => setPhone("")}
                  onSubmit={async (v) => { await api("/auth/otp/verify", "POST", { phone, code: v.code }); await reload(); router.push("/"); }} />
              </>
            )}
          </div>
          <p className="mt-4 text-xs text-slate-500">By continuing you agree to our <Link href="/terms" className="text-blue-700 underline">Terms</Link> and <Link href="/privacy" className="text-blue-700 underline">Privacy Policy</Link>.</p>
          <Link href="/admin/login" className="mt-4 block text-sm text-blue-700">Staff login</Link>
        </section>

        <section className="overflow-hidden rounded-3xl bg-gradient-to-br from-blue-800 via-blue-700 to-teal-600 p-6 text-white sm:p-8 lg:order-1">
          <p className="inline-block rounded-full bg-white/15 px-3 py-1 text-xs font-semibold tracking-wide">MEDICINES · HEALTHCARE · WELLNESS</p>
          <h2 className="mt-3 text-3xl font-extrabold leading-tight sm:text-4xl">Care for your family, <span className="text-amber-300">delivered home</span></h2>
          <p className="mt-2 max-w-md text-blue-50">Affordable medicines and health essentials from {name}.</p>
          <HeroArt className="mt-4 w-full" />
        </section>
      </div>

      {store?.banner && <p className="rounded-2xl border border-amber-300 bg-amber-50 p-4 font-semibold text-amber-900">{store.banner}</p>}

      <ul aria-label="Offers" className="grid gap-3 sm:grid-cols-3">
        {offers.map((o) => (
          <li key={o.tag} className={`rounded-2xl bg-gradient-to-br ${o.style} p-4 text-white shadow-md`}>
            <span className="rounded-full bg-black/20 px-2 py-0.5 text-[11px] font-bold tracking-wider">{o.tag}</span>
            <p className="mt-2 text-lg font-extrabold leading-snug">{o.title}</p>
            <p className="text-sm">{o.text}</p>
          </li>
        ))}
      </ul>

      <ul aria-label="Benefits" className="grid gap-3 sm:grid-cols-3">
        {BENEFITS.map(({ Art, title, text }) => (
          <li key={title} className="card flex items-center gap-3 rounded-2xl">
            <Art className="size-16 shrink-0" />
            <div><p className="font-bold text-slate-900">{title}</p><p className="text-sm text-slate-500">{text}</p></div>
          </li>
        ))}
      </ul>

      <ul aria-label="What you can shop for" className="grid grid-cols-3 gap-3">
        {AISLES.map(({ Art, name: aisle }) => (
          <li key={aisle} className="rounded-2xl border border-slate-200 bg-white p-3 text-center">
            <Art className="mx-auto h-20 w-full sm:h-28" />
            <p className="mt-2 text-xs font-bold text-slate-800 sm:text-sm">{aisle}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
