"use client";
import Link from "next/link";
import { useApp } from "./ui";

/** Shows its content only to a signed-in customer. The API enforces the same rule. */
export function Customer({ children }: { children: React.ReactNode }) {
  const { user } = useApp();
  if (user === undefined) return <p>Loading…</p>;
  if (user?.role !== "CUSTOMER") return <div className="card text-center"><p className="mb-3">Please log in to continue.</p><Link className="btn" href="/login">Login with mobile OTP</Link></div>;
  return <>{children}</>;
}

export const ADDRESS_FIELDS = [
  { name: "name", label: "Full name", required: true }, { name: "phone", label: "Mobile", type: "tel" as const, required: true },
  { name: "line1", label: "House, street", required: true }, { name: "line2", label: "Area, landmark" },
  { name: "city", label: "City", required: true }, { name: "state", label: "State", required: true }, { name: "pincode", label: "Pincode", required: true },
];
