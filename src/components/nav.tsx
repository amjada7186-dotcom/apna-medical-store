"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "./ui";

/** Goes to the previous page. Opened directly, it goes to `home` so it never leaves the site. */
export function BackButton({ home }: { home: string }) {
  const router = useRouter();
  const back = () => {
    const nav = (window as { navigation?: { canGoBack: boolean } }).navigation;
    if (nav ? nav.canGoBack : window.history.length > 1) router.back();
    else router.push(home);
  };
  return <button type="button" onClick={back} className="btn-alt no-print mb-3 gap-1"><span aria-hidden>←</span> Back</button>;
}

/**
 * Cart quantity and unread notifications for the signed-in customer, read from the existing APIs.
 * Refreshes on page change, after any change, when the tab is shown again, and every minute.
 */
export function useBadges(customerId: number | undefined, path: string) {
  const [badges, setBadges] = useState({ cart: 0, unread: false, owner: 0 });
  useEffect(() => {
    if (!customerId) return;
    let latest = 0, stopped = false;
    const load = async () => {
      const n = ++latest;
      const [cart, notes] = await Promise.all([api("/cart").catch(() => null), api("/notifications").catch(() => null)]);
      if (stopped || n !== latest) return;
      setBadges((old) => ({
        owner: customerId,
        cart: cart ? cart.items.reduce((sum: number, i: { quantity: number }) => sum + i.quantity, 0) : old.owner === customerId ? old.cart : 0,
        unread: notes ? notes.some((note: { read: boolean }) => !note.read) : old.owner === customerId && old.unread,
      }));
    };
    const visible = () => { if (document.visibilityState === "visible") load(); };
    load();
    window.addEventListener("ams:changed", load);
    document.addEventListener("visibilitychange", visible);
    const timer = setInterval(visible, 60_000);
    return () => { stopped = true; clearInterval(timer); window.removeEventListener("ams:changed", load); document.removeEventListener("visibilitychange", visible); };
  }, [customerId, path]);
  // Never show one customer's counts to the next.
  return customerId && badges.owner === customerId ? badges : { cart: 0, unread: false };
}
