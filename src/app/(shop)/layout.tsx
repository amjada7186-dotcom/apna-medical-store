"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { BackButton, useBadges } from "@/components/nav";
import { WhatsAppButton } from "@/components/product-extras";
import { api, useApp, useLoad } from "@/components/ui";

const MAIN = [["/", "Home"], ["/categories", "Categories"], ["/medicines", "All Medicines"], ["/cart", "Cart"], ["/wishlist", "Wishlist"], ["/prescriptions", "Upload Prescription"], ["/orders", "My Orders"], ["/profile", "My Profile"], ["/addresses", "My Addresses"], ["/notifications", "Notifications"]];
const FOOT = [["/help", "Help and Support"], ["/about", "About Us"], ["/contact", "Contact Us"], ["/privacy", "Privacy Policy"], ["/terms", "Terms and Conditions"]];

export default function ShopLayout({ children }: { children: React.ReactNode }) {
  const { user, reload, toast } = useApp();
  const path = usePathname(), router = useRouter();
  const store = useLoad("/store").data;
  const badges = useBadges(user?.role === "CUSTOMER" ? user.id : undefined, path);
  return (
    <div className="flex min-h-screen flex-col">
      <header className="bg-blue-700 text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-4 py-3">
          <Link href="/" className="text-lg font-bold">✚ {store?.storeName ?? "Apna Medical Store"}</Link>
          <form role="search" className="order-last flex w-full gap-2 sm:order-none sm:ml-auto sm:w-96" onSubmit={(e) => { e.preventDefault(); router.push(`/medicines?q=${encodeURIComponent(String(new FormData(e.currentTarget).get("q")))}`); }}>
            <input name="q" aria-label="Search medicines" placeholder="Search medicines" className="!text-slate-900" />
            <button className="rounded-lg bg-white px-3 text-sm font-semibold text-blue-700">Search</button>
          </form>
          <span className="ml-auto flex items-center gap-2 sm:ml-0">
            <Link href="/notifications" className="flex flex-col items-center text-[10px] leading-tight">
              <span className="relative">
                <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 9H3c0-1 3-2 3-9" /><path d="M10 21a2 2 0 0 0 4 0" /></svg>
                {badges.unread && <span data-testid="bell-dot" role="img" aria-label="unread" className="absolute -right-0.5 -top-0.5 size-2.5 rounded-full bg-red-600 ring-2 ring-blue-700" />}
              </span>
              Notifications
            </Link>
            {user?.role === "CUSTOMER"
              ? <button onClick={async () => { await api("/auth/logout", "POST"); await reload(); toast("Logged out"); router.push("/"); }}>Logout</button>
              : <Link href="/login">Login</Link>}
          </span>
        </div>
      </header>
      <nav aria-label="Main" className="border-b bg-white">
        <div className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-2 py-2 text-sm">
          {MAIN.map(([href, text]) => <Link key={href} href={href} className={`whitespace-nowrap rounded-lg px-3 py-1.5 ${path === href ? "bg-blue-100 font-semibold text-blue-800" : "hover:bg-slate-100"}`}>
            {text}
            {href === "/cart" && badges.cart > 0 && <span data-testid="cart-count" className="ml-1 inline-block min-w-5 rounded-full bg-red-600 px-1.5 text-center text-xs font-bold leading-5 text-white">{badges.cart > 99 ? "99+" : badges.cart}</span>}
            {href === "/notifications" && badges.unread && <span data-testid="unread-dot" role="img" aria-label="unread" className="ml-1 inline-block size-2.5 rounded-full bg-red-600 align-top" />}
          </Link>)}
        </div>
      </nav>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-5">
        {path !== "/" && path !== "/login" && <BackButton home="/" />} {/* the login screen has its own */}
        {children}
      </main>
      <footer className="border-t bg-white px-4 pb-20 pt-5 text-sm">
        <div className="mx-auto flex max-w-6xl flex-wrap gap-4">{FOOT.map(([href, text]) => <Link key={href} href={href} className="text-blue-700">{text}</Link>)}</div>
        {store?.drugLicence && <p className="mx-auto mt-2 max-w-6xl text-slate-500">Drug Licence: {store.drugLicence} · Pharmacist: {store.pharmacistName} {store.pharmacistRegNo}</p>}
      </footer>
      <WhatsAppButton />
    </div>
  );
}
