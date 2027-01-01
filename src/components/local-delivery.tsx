"use client";
import { useEffect, useState } from "react";
import { api, useApp } from "./ui";

type Point = { lat: number; lng: number };
type Check = { enabled: boolean; available: boolean; reason?: string; distanceKm?: number; minMinutes?: number; maxMinutes?: number; canShareLocation: boolean };

/** Delivery choice at checkout. `order` is empty unless Local Fast Delivery is chosen and available. */
export function useLocalDelivery(addressId?: number) {
  const { toast } = useApp();
  const [location, setLocation] = useState<Point>();
  const [chosen, setChosen] = useState(false);
  const [locating, setLocating] = useState(false);
  const [state, setState] = useState<{ key: string; check: Check | null }>({ key: "", check: null });
  const key = addressId ? `${addressId}:${location?.lat},${location?.lng}` : "";

  useEffect(() => {
    if (!addressId) return;
    let stale = false;
    api<Check>("/local-delivery/check", "POST", { addressId, location })
      .catch(() => null) // if the check fails, PIN code delivery still works
      .then((check) => { if (!stale) setState({ key, check }); });
    return () => { stale = true; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const check = key && state.key === key ? state.check : null;
  const local = chosen && !!check?.available;

  const locate = () => {
    if (!navigator.geolocation) return toast("This browser cannot share location", true);
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setLocating(false);
        if (p.coords.accuracy > 2000) return toast("Your location is not precise enough. Try again with GPS on.", true);
        setLocation({ lat: p.coords.latitude, lng: p.coords.longitude });
      },
      () => { setLocating(false); toast("Could not get your location. Check the browser permission.", true); },
      { enableHighAccuracy: true, timeout: 15000 },
    );
  };

  return {
    check, local, location, locate, locating, choose: setChosen,
    // Wait for the answer only when the customer had picked local delivery, so the choice never changes silently.
    checking: chosen && !!key && state.key !== key,
    order: local ? { delivery: "LOCAL" as const, location } : {},
  };
}

export function DeliveryOption({ local: d }: { local: ReturnType<typeof useLocalDelivery> }) {
  const c = d.check;
  if (!c?.enabled) return null; // not offered: checkout looks as it always did
  return (
    <section className="card space-y-2" aria-label="Delivery option">
      <h2 className="font-semibold">Delivery option</h2>
      <label className="flex gap-2 text-sm"><input type="radio" name="delivery" checked={!d.local} onChange={() => d.choose(false)} />PIN Code Delivery</label>
      <label className={`flex gap-2 text-sm ${c.available ? "" : "text-slate-400"}`}>
        <input type="radio" name="delivery" checked={d.local} disabled={!c.available} onChange={() => d.choose(true)} />
        <span><b>Local Fast Delivery</b>{c.available && ` — about ${c.minMinutes}–${c.maxMinutes} minutes (around ${c.distanceKm} km)`}</span>
      </label>
      {!c.available && <p className="text-sm text-slate-600">{c.reason}</p>}
      {c.available && <p className="text-xs text-slate-500">This is an estimate, not a guaranteed time.</p>}
      {c.canShareLocation && (
        <div>
          <button type="button" className="btn-alt" disabled={d.locating} onClick={d.locate}>{d.locating ? "Finding you…" : d.location ? "Update my location" : "Use my current location"}</button>
          <p className="mt-1 text-xs text-slate-500">Share it only if you are at the delivery address. Your coordinates are not saved.</p>
        </div>
      )}
    </section>
  );
}

export function LocalBadge({ address }: { address: any }) {
  const l = address?.localDelivery;
  if (!l) return null;
  return <p className="mt-2 rounded-lg bg-emerald-50 p-2 text-sm text-emerald-900"><b>Local Fast Delivery</b> · estimated {l.minMinutes}–{l.maxMinutes} minutes · about {l.distanceKm} km</p>;
}
