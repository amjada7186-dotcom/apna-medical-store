"use client";
import { useState } from "react";
import { Grid, ProductCard } from "./shop";
import { api, money, useLoad } from "./ui";

export const whatsAppLink = (number: string, text: string) => `https://wa.me/91${number.replace(/\D/g, "").slice(-10)}?text=${encodeURIComponent(text)}`;

export function PinCheck() {
  const [pin, setPin] = useState("");
  const [result, setResult] = useState<any>();
  const [error, setError] = useState("");
  return (
    <div className="rounded-lg border border-slate-200 p-3 text-sm">
      <form className="flex items-end gap-2" onSubmit={async (e) => {
        e.preventDefault();
        setError(""); setResult(undefined);
        try { setResult(await api(`/delivery-check?pincode=${pin}`)); } catch (x) { setError((x as Error).message); }
      }}>
        <label className="flex-1 font-medium">Check delivery to your PIN code
          <input inputMode="numeric" maxLength={6} value={pin} onChange={(e) => { setPin(e.target.value.replace(/\D/g, "")); setResult(undefined); setError(""); }} placeholder="6-digit PIN code" />
        </label>
        <button className="btn-alt">Check</button>
      </form>
      <div data-testid="pin-result" aria-live="polite">
        {error && <p className="mt-2 text-red-600">{error}</p>}
        {result?.status === "AVAILABLE" && <div className="mt-2">
          <p className="font-semibold text-green-700">Delivery available</p>
          <p>Delivery charge {money(result.deliveryFee)} · free on orders of {money(result.freeDeliveryAbove)} or more</p>
          {result.estimate && <p>Local Fast Delivery: about {result.estimate.minMinutes}–{result.estimate.maxMinutes} minutes{result.localOnly && " (choose it at checkout)"}</p>}
        </div>}
        {result?.status === "NOT_AVAILABLE" && <p className="mt-2 font-semibold text-red-600">Delivery not available to this PIN code</p>}
        {result?.status === "UNKNOWN" && <p className="mt-2 text-amber-700">{result.message}</p>}
      </div>
    </div>
  );
}

export function Related({ id }: { id: number }) {
  const load = useLoad<any[]>(`/products/${id}/related`);
  const [shown, setShown] = useState(8);
  if (!load.data?.length) return null;
  return (
    <section className="mt-6" aria-label="You may also like">
      <h2 className="mb-1 text-lg font-bold">You may also like</h2>
      <p className="mb-3 text-xs text-slate-500">Other products from our store. These are not medical advice or substitutes for a prescribed medicine.</p>
      <Grid>{load.data.slice(0, shown).map((p) => <ProductCard key={p.id} p={p} />)}</Grid>
      {load.data.length > shown && <button type="button" className="btn-alt mt-3" onClick={() => setShown(shown + 8)}>Show more</button>}
    </section>
  );
}

/** Floating chat button. It opens WhatsApp with the message filled in; the customer presses Send. */
export function WhatsAppButton() {
  const w = useLoad("/whatsapp").data;
  if (!w?.enabled) return null;
  return (
    <a href={whatsAppLink(w.number, w.message)} target="_blank" rel="noopener noreferrer" aria-label="Chat on WhatsApp" title="Chat on WhatsApp"
      className="fixed bottom-4 right-4 z-40 flex size-12 items-center justify-center rounded-full bg-green-600 text-white shadow-lg print:hidden">
      <svg viewBox="0 0 24 24" className="size-7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3a9 9 0 0 0-7.8 13.5L3 21l4.6-1.2A9 9 0 1 0 12 3z" /><path d="M8.5 8.5c0 4 3 7 7 7l1-1.8-2.3-1.1-1 1c-1.2-.5-2.3-1.6-2.8-2.8l1-1L10.3 7.5z" /></svg>
    </a>
  );
}
