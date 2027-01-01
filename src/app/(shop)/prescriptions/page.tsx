"use client";
import { Customer } from "@/components/account";
import { RxEntry } from "@/components/rx";
import { api, date, label, State, Table, Title, useAction, useLoad } from "@/components/ui";

function Prescriptions() {
  const load = useLoad("/prescriptions");
  const { busy, run } = useAction();
  return (
    <>
      <p className="mb-2 text-sm text-slate-600">The upload below is only for prescription medicines you are buying from your cart. For a pharmacist quotation, use “अपना पर्चा अपलोड करें” above.</p>
      <form className="card mb-4 flex flex-wrap items-center gap-3" onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        if (await run(() => api("/prescriptions", "POST", new FormData(form)), "Prescription uploaded")) { form.reset(); load.reload(); }
      }}>
        <label className="text-sm">Photo or PDF (max 4 MB) <input type="file" name="file" accept="image/jpeg,image/png,image/webp,application/pdf" required /></label>
        <button className="btn" disabled={busy}>{busy ? "Uploading…" : "Upload"}</button>
      </form>
      <State load={load}>{(rows) => <Table head={["No.", "Uploaded", "Status", "Pharmacist note", "File"]} rows={rows.map((r: any) => [`#${r.id}`, date(r.createdAt), label(r.status), r.note, <a className="text-blue-700" href={`/api/files/${r.fileId}`} target="_blank">View</a>])} />}</State>
    </>
  );
}
export default function Page() { return <><Title>Prescription Upload</Title><Customer><RxEntry /><Prescriptions /></Customer></>; }
