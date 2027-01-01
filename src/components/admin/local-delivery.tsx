"use client";
import { useState } from "react";
import { api, date, Field, Form, label, money, State, useApp, useLoad } from "../ui";
import { Filter, List } from "./list";
import { Detail } from "./orders";

const DAYS = [["mon", "Monday"], ["tue", "Tuesday"], ["wed", "Wednesday"], ["thu", "Thursday"], ["fri", "Friday"], ["sat", "Saturday"], ["sun", "Sunday"]];
const FIELDS: Field[] = [
  { name: "enabled", label: "Offer Local Fast Delivery", type: "checkbox" },
  { name: "lat", label: "Store latitude" }, { name: "lng", label: "Store longitude" },
  { name: "radiusKm", label: "Maximum delivery distance (km)", required: true },
  { name: "roadFactor", label: "Road distance factor (1 to 3, used with GPS)", required: true },
  { name: "bands", label: "Delivery times, one per line: up to km = minutes (2 = 10-15)", type: "textarea" },
  { name: "areas", label: "Service areas, optional, one per line: pincode = km from store (271801 = 2)", type: "textarea" },
  { name: "openTime", label: "Opens at (24-hour, IST)", required: true }, { name: "closeTime", label: "Closes at (24-hour, IST)", required: true },
  ...DAYS.map(([name, text]) => ({ name, label: text, type: "checkbox" as const })),
  { name: "extraMinutes", label: "Extra minutes to add when busy", type: "number", required: true },
  { name: "maxActiveOrders", label: "Pause after this many open local orders (0 = no limit)", type: "number", required: true },
];

function SettingsForm() {
  const load = useLoad("/admin/local-delivery");
  const { toast } = useApp();
  const [here, setHere] = useState<{ lat: number; lng: number; values?: object }>();
  const fillHere = () => navigator.geolocation?.getCurrentPosition(
    (p) => { setHere({ lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6) }); toast("Location filled in. Press Save."); },
    () => toast("Could not get your location. Check the browser permission.", true), { enableHighAccuracy: true, timeout: 15000 });
  return (
    <State load={load}>{(s) => (
      <div className="card mb-6 space-y-3">
        <h2 className="font-semibold">Settings</h2>
        <p className="text-sm text-slate-500">PIN code delivery is not affected by these settings. Delivery charges are the same for both options.</p>
        <button type="button" className="btn-alt" onClick={fillHere}>Use my current location as the store</button>
        <Form key={here ? `${here.lat},${here.lng}` : "saved"} fields={FIELDS} initial={{ ...s, ...here }} submit="Save local delivery" onSubmit={async (v) => { await api("/admin/local-delivery", "PUT", v); setHere(undefined); await load.reload(); }} />
      </div>
    )}</State>
  );
}

export function LocalDelivery() {
  const { user } = useApp();
  const [status, setStatus] = useState("PENDING,CONFIRMED,PROCESSING,PACKED,OUT_FOR_DELIVERY");
  const [open, setOpen] = useState<number>();
  return (
    <>
      {user?.permissions.includes("owner") && <SettingsForm />}
      <List key={status} title="Local delivery orders" search={false} path={`/admin/local-delivery/orders?status=${status}`} head={["Order", "Date", "Customer", "Estimate", "Total", "Status", ""]}
        filters={<Filter label="Status" value={status} onChange={setStatus} options={[["PENDING,CONFIRMED,PROCESSING,PACKED,OUT_FOR_DELIVERY", "Open orders"], ["DELIVERED", "Delivered"], ["CANCELLED", label("CANCELLED")], ["", "All"]]} />}
        above={(reload) => open ? <Detail key={open} id={open} onClose={() => setOpen(undefined)} onChange={reload} /> : null}
        row={(o) => [`#${o.id}`, date(o.createdAt), `${o.user.name || ""} ${o.user.phone ?? ""}`, `${o.address.localDelivery.minMinutes}–${o.address.localDelivery.maxMinutes} min · ${o.address.localDelivery.distanceKm} km`, money(o.total), label(o.status),
          <button className="btn-alt whitespace-nowrap" onClick={() => setOpen(o.id)}>View details</button>]} />
    </>
  );
}
