"use client";
import { useRouter } from "next/navigation";
import { ProductEditor } from "@/components/admin/products";

export default function Page() {
  const router = useRouter();
  return <ProductEditor onSaved={(p) => router.push(`/admin/products/${p.id}`)} onCancel={() => router.push("/admin/products")} />;
}
