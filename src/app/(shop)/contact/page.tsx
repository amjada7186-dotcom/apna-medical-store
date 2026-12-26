"use client";
import { ContactForm } from "@/components/info";
import { Title, useLoad } from "@/components/ui";

export default function Contact() {
  const s = useLoad("/store").data;
  return <><Title>Contact Us</Title>
    <div className="card mb-4 text-sm">{s?.address && <p>{s.address}</p>}{s?.phone && <p>Phone: <a href={`tel:${s.phone}`}>{s.phone}</a></p>}{s?.email && <p>Email: <a href={`mailto:${s.email}`}>{s.email}</a></p>}{s?.hours && <p>Hours: {s.hours}</p>}{s && !s.phone && !s.address && <p>Contact details will appear here once the store adds them.</p>}</div>
    <ContactForm /></>;
}
