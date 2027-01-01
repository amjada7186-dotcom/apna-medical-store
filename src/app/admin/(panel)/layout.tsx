"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { MENU } from "@/components/admin/menu";
import { BackButton } from "@/components/nav";
import { api, useApp } from "@/components/ui";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user, reload } = useApp();
  const router = useRouter(), path = usePathname();
  const [open, setOpen] = useState(false);
  const allowed = !!user && user.role !== "CUSTOMER";
  useEffect(() => { if (user !== undefined && !allowed) router.replace("/admin/login"); }, [user, allowed, router]);
  useEffect(() => setOpen(false), [path]);
  if (!allowed) return <p className="p-6">Loading…</p>;
  return (
    <div className="min-h-screen lg:flex">
      <header className="flex items-center justify-between bg-blue-800 p-3 text-white lg:hidden">
        <b>Apna Admin</b><button className="rounded border px-3 py-1" aria-expanded={open} onClick={() => setOpen(!open)}>Menu</button>
      </header>
      <aside className={`${open ? "block" : "hidden"} bg-white p-3 lg:block lg:w-56 lg:shrink-0 lg:border-r`}>
        <p className="mb-2 hidden font-bold text-blue-800 lg:block">✚ Apna Admin</p>
        <nav aria-label="Admin" className="flex flex-col text-sm">
          {MENU.filter(([, , p]) => !p || user.permissions.includes(p)).map(([slug, title]) => {
            const href = slug ? `/admin/${slug}` : "/admin";
            return <Link key={slug} href={href} className={`rounded px-3 py-1.5 ${path === href ? "bg-blue-100 font-semibold text-blue-800" : "hover:bg-slate-100"}`}>{title}</Link>;
          })}
          <button className="rounded px-3 py-1.5 text-left text-red-600" onClick={async () => { await api("/auth/logout", "POST"); await reload(); router.replace("/admin/login"); }}>Logout</button>
        </nav>
        <p className="mt-3 text-xs text-slate-500">{user.name} · {user.role}</p>
      </aside>
      <main className="min-w-0 flex-1 p-4">
        {path !== "/admin" && <BackButton home="/admin" />}
        {children}
      </main>
    </div>
  );
}
