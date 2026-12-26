"use client";
import { useParams, useRouter } from "next/navigation";
import { ProductEditor } from "@/components/admin/products";

export default function Page() {
  const router = useRouter();
  const { id } = useParams();
  return <ProductEditor id={Number(id)} onSaved={() => router.push("/admin/products")} onCancel={() => router.push("/admin/products")} />;
}
