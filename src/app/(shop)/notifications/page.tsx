"use client";
import { Customer } from "@/components/account";
import { api, Button, date, State, Title, useLoad } from "@/components/ui";

function Notifications() {
  const load = useLoad("/notifications");
  return (
    <State load={load}>{(rows) => (
      <div className="space-y-2">
        <div className="flex gap-2"><button className="btn-alt" onClick={load.reload}>Refresh</button><Button className="btn-alt" onClick={async () => { await api("/notifications/read", "POST"); await load.reload(); }}>Mark all as read</Button></div>
        {rows.map((n: any) => <div key={n.id} className={`card ${n.read ? "" : "border-l-4 border-l-blue-700"}`}><b>{n.title}</b><p className="text-sm">{n.body}</p><p className="text-xs text-slate-500">{date(n.createdAt)}</p></div>)}
        {!rows.length && <p className="card">No notifications.</p>}
      </div>
    )}</State>
  );
}
export default function Page() { return <><Title>Notifications</Title><Customer><Notifications /></Customer></>; }
