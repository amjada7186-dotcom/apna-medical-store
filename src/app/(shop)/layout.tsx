"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { api, useApp, useLoad } from "@/components/ui";

const MAIN = [["/", "Home"], ["/categories", "Categories"], ["/medicines", "All Medicines"], ["/cart", "Cart"], ["/wishlist", "Wishlist"], ["/prescriptions", "Upload Prescription"], ["/orders", "My Orders"], ["/profile", "My Profile"], ["/addresses", "My Addresses"], ["/notifications", "Notifications"]];
const FOOT = [["/help", "Help and Support"], ["/about", "About Us"], ["/contact", "Contact Us"], ["/privacy", "Privacy Policy"], ["/terms", "Terms and Conditions"]];

export default function ShopLayout({ children }: { children: React.ReactNode }) {
  const { user, reload, toast } = useApp();
  const path = usePathname(), router = useRouter();
  const store = useLoad("/store").data;
  return (
    <div className="flex min-h-screen flex-col">
      <header className="bg-blue-700 text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-4 py-3">
          <Link href="/" className="text-lg font-bold">✚ {store?.storeName ?? "Apna Medical Store"}</Link>
          <form role="search" className="order-last flex w-full gap-2 sm:order-none sm:ml-auto sm:w-96" onSubmit={(e) => { e.preventDefault(); router.push(`/medicines?q=${encodeURIComponent(String(new FormData(e.currentTarget).get("q")))}`); }}>
            <input name="q" aria-label="Search medicines" placeholder="Search medicines" className="!text-slate-900" />
            <button className="rounded-lg bg-white px-3 text-sm font-semibold text-blue-700">Search</button>
          </form>
          <span className="ml-auto sm:ml-0">
            {user?.role === "CUSTOMER"
              ? <button onClick={async () => { await api("/auth/logout", "POST"); await reload(); toast("Logged out"); router.push("/"); }}>Logout</button>
              : <Link href="/login">Login</Link>}
          </span>
        </div>
      </header>
      <nav aria-label="Main" className="border-b bg-white">
        <div className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-2 py-2 text-sm">
          {MAIN.map(([href, text]) => <Link key={href} href={href} className={`whitespace-nowrap rounded-lg px-3 py-1.5 ${path === href ? "bg-blue-100 font-semibold text-blue-800" : "hover:bg-slate-100"}`}>{text}</Link>)}
        </div>
      </nav>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-5">{children}</main>
      <footer className="border-t bg-white px-4 py-5 text-sm">
        <div className="mx-auto flex max-w-6xl flex-wrap gap-4">{FOOT.map(([href, text]) => <Link key={href} href={href} className="text-blue-700">{text}</Link>)}</div>
        {store?.drugLicence && <p className="mx-auto mt-2 max-w-6xl text-slate-500">Drug Licence: {store.drugLicence} · Pharmacist: {store.pharmacistName} {store.pharmacistRegNo}</p>}
      </footer>
    </div>
  );
}
