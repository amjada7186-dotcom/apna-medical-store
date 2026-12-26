"use client";
import { api, Form, Title, useLoad } from "./ui";

export function TextPage({ title, field }: { title: string; field: "about" | "privacy" | "terms" }) {
  const store = useLoad("/store").data;
  return <><Title>{title}</Title><div className="card whitespace-pre-line">{store?.[field] ?? "Loading…"}</div></>;
}

export function ContactForm() {
  return <div className="card"><h2 className="mb-2 font-semibold">Send us a message</h2>
    <Form fields={[{ name: "name", label: "Your name", required: true }, { name: "contact", label: "Mobile or email", required: true }, { name: "message", label: "Message", type: "textarea", required: true }]}
      reset submit="Send" done="Message sent" onSubmit={(v) => api("/tickets", "POST", v)} /></div>;
}
