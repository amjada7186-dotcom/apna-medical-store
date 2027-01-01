"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

export async function api<T = any>(path: string, method = "GET", body?: unknown): Promise<T> {
  const form = body instanceof FormData;
  const res = await fetch(`/api${path}`, {
    method, body: form ? body : body === undefined ? undefined : JSON.stringify(body),
    headers: body === undefined || form ? undefined : { "content-type": "application/json" },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? "Request failed");
  if (method !== "GET") window.dispatchEvent(new Event("ams:changed")); // lets the cart count and notification dot refresh
  return data as T;
}

export const money = (p: number) => `₹${(p / 100).toLocaleString("en-IN", { minimumFractionDigits: 2 })}`;
export const date = (d: string) => new Date(d).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric" });
export const label = (s: string) => s.replaceAll("_", " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase());

export type User = { id: number; name: string; phone: string | null; email: string | null; role: string; permissions: string[] };
type App = { user: User | null | undefined; reload: () => Promise<void>; toast: (msg: string, bad?: boolean) => void };
const AppContext = createContext<App>(null!);
export const useApp = () => useContext(AppContext);

export function Providers({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const reload = useCallback(async () => setUser((await api("/auth/me").catch(() => ({ user: null }))).user), []);
  const toast = useCallback((text: string, bad?: boolean) => {
    setMsg({ text, bad });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setMsg(null), 5000);
  }, []);
  useEffect(() => {
    reload();
    if (process.env.NODE_ENV === "production") navigator.serviceWorker?.register("/sw.js").catch(() => {});
  }, [reload]);
  return (
    <AppContext.Provider value={{ user, reload, toast }}>
      {children}
      {msg && <div role="status" className={`fixed inset-x-4 bottom-4 z-50 mx-auto max-w-md rounded-lg px-4 py-3 text-sm text-white shadow-lg ${msg.bad ? "bg-red-600" : "bg-green-700"}`}>{msg.text}</div>}
    </AppContext.Provider>
  );
}

/** Loads data from the API, with refresh. */
export function useLoad<T = any>(path: string | null) {
  const [state, setState] = useState<{ data?: T; error?: string; loading: boolean; path?: string }>({ loading: true });
  const latest = useRef(0);
  const reload = useCallback(async () => {
    if (!path) return;
    const n = ++latest.current;
    setState((s) => ({ ...s, loading: true }));
    try {
      const data = await api<T>(path);
      if (n === latest.current) setState({ data, loading: false, path });
    } catch (e) {
      if (n === latest.current) setState({ error: (e as Error).message, loading: false, path });
    }
  }, [path]);
  useEffect(() => { reload(); }, [reload]);
  return { ...state, reload };
}

/** Runs one action at a time, showing its result. Used by every button to stop double submits. */
export function useAction() {
  const { toast } = useApp();
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const run = useCallback(async (fn: () => Promise<unknown>, success?: string) => {
    if (running.current) return false;
    running.current = true; setBusy(true);
    try { await fn(); if (success) toast(success); return true; }
    catch (e) { toast((e as Error).message, true); return false; }
    finally { running.current = false; setBusy(false); }
  }, [toast]);
  return { busy, run };
}

export function Button({ onClick, children, className = "btn", confirm: ask, done, disabled }: { onClick: () => Promise<unknown>; children: React.ReactNode; className?: string; confirm?: string; done?: string; disabled?: boolean }) {
  const { busy, run } = useAction();
  return <button type="button" className={className} disabled={busy || disabled} onClick={() => (!ask || window.confirm(ask)) && run(onClick, done)}>{busy ? "Please wait…" : children}</button>;
}

export type Field = { name: string; label: string; type?: "text" | "number" | "money" | "email" | "tel" | "password" | "date" | "textarea" | "checkbox" | "select"; options?: [string | number, string][]; required?: boolean; value?: unknown };

/** A form built from field definitions. Money fields are typed in rupees and sent in paise. */
export function Form({ fields, initial, submit, onSubmit, onCancel, done = "Saved", reset }: {
  fields: Field[]; initial?: Record<string, any>; submit: string; onSubmit: (values: Record<string, any>) => Promise<unknown>; onCancel?: () => void; done?: string; reset?: boolean;
}) {
  const { busy, run } = useAction();
  return (
    <form className="grid gap-3 sm:grid-cols-2" onSubmit={async (e) => {
      e.preventDefault();
      const form = e.currentTarget, data = new FormData(form);
      const values: Record<string, any> = {};
      for (const f of fields) {
        const raw = String(data.get(f.name) ?? "");
        if (f.type === "checkbox") values[f.name] = data.has(f.name);
        else if (f.type === "money") values[f.name] = raw === "" ? undefined : Math.round(Number(raw) * 100);
        else if (f.type === "number") values[f.name] = raw === "" ? undefined : Number(raw);
        else if (f.type === "select") values[f.name] = raw === "" ? undefined : typeof f.options?.[0]?.[0] === "number" ? Number(raw) : raw;
        else values[f.name] = raw;
      }
      if ((await run(() => onSubmit(values), done)) && reset) form.reset();
    }}>
      {fields.map((f) => {
        const v = initial?.[f.name] ?? f.value;
        const common = { name: f.name, required: f.required };
        if (f.type === "checkbox") return <label key={f.name} className="flex items-center gap-2 text-sm"><input type="checkbox" name={f.name} defaultChecked={!!v} className="size-4" />{f.label}</label>;
        return (
          <label key={f.name} className={`text-sm font-medium ${f.type === "textarea" ? "sm:col-span-2" : ""}`}>
            {f.label}{f.required && <span className="text-red-600"> *</span>}
            {f.type === "textarea" ? <textarea {...common} rows={4} defaultValue={v ?? ""} />
              : f.type === "select" ? <select {...common} defaultValue={v ?? ""}><option value="">Select…</option>{f.options?.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
              : <input {...common} type={f.type === "money" ? "number" : f.type ?? "text"} step={f.type === "money" ? "0.01" : undefined}
                  defaultValue={v == null ? "" : f.type === "money" ? v / 100 : f.type === "date" ? String(v).slice(0, 10) : v} />}
          </label>
        );
      })}
      <div className="flex gap-2 sm:col-span-2">
        <button className="btn" disabled={busy}>{busy ? "Saving…" : submit}</button>
        {onCancel && <button type="button" className="btn-alt" onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  );
}

export function State({ load, children }: { load: { data?: any; error?: string; loading: boolean; reload: () => void }; children: (data: any) => React.ReactNode }) {
  if (load.error) return <div className="card text-red-600">{load.error} <button className="btn-alt ml-2" onClick={load.reload}>Retry</button></div>;
  if (load.data === undefined) return <p className="p-4 text-slate-500">Loading…</p>;
  return <>{children(load.data)}</>;
}

export function Table({ head, rows, empty = "Nothing to show yet." }: { head: string[]; rows: React.ReactNode[][]; empty?: string }) {
  if (!rows.length) return <p className="card text-slate-500">{empty}</p>;
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
      <table className="w-full text-left text-sm">
        <thead className="bg-slate-100"><tr>{head.map((h) => <th key={h} className="whitespace-nowrap px-3 py-2">{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i} className="border-t border-slate-100 align-top">{r.map((c, j) => <td key={j} className="px-3 py-2">{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

export function Pager({ page, total, size, onPage }: { page: number; total: number; size: number; onPage: (n: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / size));
  return (
    <div className="mt-3 flex items-center justify-between text-sm">
      <button className="btn-alt" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button>
      <span>Page {page} of {pages} · {total} records</span>
      <button className="btn-alt" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</button>
    </div>
  );
}

export const Title = ({ children, actions }: { children: React.ReactNode; actions?: React.ReactNode }) => (
  <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><h1 className="text-xl font-bold">{children}</h1><div className="flex flex-wrap gap-2">{actions}</div></div>
);
