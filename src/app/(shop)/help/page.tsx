"use client";
import Link from "next/link";
import { ContactForm } from "@/components/info";
import { Title, useLoad } from "@/components/ui";

export default function Help() {
  const s = useLoad("/store").data;
  const faq = [["How do I order a prescription medicine?", "Upload your prescription, add the medicine to your cart and select the prescription at checkout."],
    ["How do I track an order?", "Open My Orders and choose Track."], ["Can I cancel?", "Yes, from the order page until the order is packed."],
    ["What is the return period?", `${s?.returnDays ?? "…"} days after delivery, subject to review by the pharmacy.`]];
  return <><Title actions={<Link className="btn-alt" href="/orders">My orders</Link>}>Help and Support</Title>
    <div className="mb-4 space-y-2">{faq.map(([q, a]) => <details key={q} className="card"><summary className="cursor-pointer font-semibold">{q}</summary><p className="mt-2 text-sm">{a}</p></details>)}</div>
    <ContactForm /></>;
}
