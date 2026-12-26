"use client";
import { useState } from "react";
import { api, Button, Field, Form, Pager, State, Table, Title, useLoad } from "../ui";

type Props = {
  title: string; path: string; head: string[]; row: (r: any, reload: () => Promise<void>) => React.ReactNode[];
  toForm?: (r: any) => any; fromForm?: (v: any) => any;
  search?: boolean; filters?: React.ReactNode; actions?: React.ReactNode;
  /** When given, rows can be added, edited and deleted. */
  fields?: Field[]; addLabel?: string; canDelete?: boolean; above?: (reload: () => Promise<void>) => React.ReactNode;
};

/** Searchable, paged table with optional add / edit / delete. */
export function List({ title, path, head, row, search = true, filters, actions, fields, addLabel = "Add", canDelete = true, above, toForm = (r) => r, fromForm = (v) => v }: Props) {
  const [q, setQ] = useState("");
  const [n, setN] = useState(1);
  const [edit, setEdit] = useState<any>(null);
  const join = path.includes("?") ? "&" : "?";
  const load = useLoad(`${path}${join}page=${n}&q=${encodeURIComponent(q)}`);
  const base = path.split("?")[0];
  return (
    <>
      <Title actions={<>{actions}<button className="btn-alt" onClick={load.reload}>Refresh</button>{fields && <button className="btn" onClick={() => setEdit({})}>{addLabel}</button>}</>}>{title}</Title>
      {above?.(load.reload)}
      {edit && fields && (
        <div className="card mb-4">
          <h2 className="mb-2 font-semibold">{edit.id ? "Edit" : addLabel}</h2>
          <Form key={edit.id ?? "new"} fields={fields} initial={edit} submit="Save" onCancel={() => setEdit(null)}
            onSubmit={async (v) => { await api(edit.id ? `${base}/${edit.id}` : base, edit.id ? "PUT" : "POST", fromForm(v)); setEdit(null); await load.reload(); }} />
        </div>
      )}
      <div className="mb-3 flex flex-wrap gap-2">
        {search && <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); setQ(String(new FormData(e.currentTarget).get("q"))); setN(1); }}>
          <input name="q" placeholder="Search" aria-label={`Search ${title}`} /><button className="btn-alt">Search</button>
        </form>}
        {filters}
      </div>
      <State load={load}>{(d) => (
        <>
          <Table head={fields ? [...head, "Actions"] : head} rows={d.rows.map((r: any) => {
            const cells = row(r, load.reload);
            if (fields) cells.push(<div className="flex gap-1">
              <button className="btn-alt" onClick={() => { setEdit(toForm(r)); window.scrollTo(0, 0); }}>Edit</button>
              {canDelete && <Button className="btn-red" confirm="Delete this record?" done="Deleted" onClick={async () => { await api(`${base}/${r.id}`, "DELETE"); await load.reload(); }}>Delete</Button>}
            </div>);
            return cells;
          })} />
          <Pager page={n} total={d.total} size={d.pageSize} onPage={setN} />
        </>
      )}</State>
    </>
  );
}

export function Filter({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return <select aria-label={label} className="!w-auto" value={value} onChange={(e) => onChange(e.target.value)}>{options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>;
}
