import { FormEvent, useState } from "react";
import { Plus, Pencil, Trash2 } from "lucide-react";
import { api } from "../../services/api";
import { useAsync, useDebounced } from "../../hooks/useAsync";
import { useToast } from "../../hooks/useToast";
import { ConfirmDialog, EmptyState, ErrorNotice, Modal, Pager, SkeletonList } from "../../components/ui";

export type Field = { key: string; label: string; type: "text" | "number" | "time" | "select" | "bool"; required?: boolean; optionsPath?: string; optionLabel?: (o: any) => string; step?: string; help?: string; default?: any };
export type Column = { key: string; label: string; render?: (r: any) => any };

export default function ResourceAdmin({ title, intro, listPath, writePath, fields, columns, noun, nameOf }:
  { title: string; intro: string; listPath: string; writePath: string; fields: Field[]; columns: Column[]; noun: string; nameOf: (r: any) => string }) {
  const toast = useToast();
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const dq = useDebounced(q, 250);
  const res = useAsync(() => api.get(listPath, { q: dq, page, page_size: 15 }), [dq, page, listPath]);
  const [editing, setEditing] = useState<any | null>(null);
  const [deleting, setDeleting] = useState<any | null>(null);
  const [busy, setBusy] = useState(false);

  const del = async () => {
    setBusy(true);
    try { await api.del(`${writePath}/${deleting.id}`); toast.success(`${noun} deleted.`); setDeleting(null); res.reload(); }
    catch (e: any) { toast.error(e.message); setDeleting(null); } finally { setBusy(false); }
  };
  return (
    <div className="stack">
      <div className="row between"><div><h1 style={{ fontSize: "2.2rem", marginBottom: 4 }}>{title}</h1><p className="muted" style={{ margin: 0 }}>{intro}</p></div>
        <button className="btn btn-primary" onClick={() => setEditing({})}><Plus size={18} /> Add {noun.toLowerCase()}</button></div>
      <div className="field" style={{ maxWidth: 380 }}><label htmlFor="rq">Search</label><input id="rq" className="input" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} /></div>
      {res.loading && <SkeletonList n={4} h={48} />}
      {res.error && <ErrorNotice message={res.error} />}
      {res.data && !res.loading && (res.data.items.length === 0 ? <EmptyState title={`No ${noun.toLowerCase()} records`}>Add one, or import a CSV.</EmptyState> : (
        <div className="table-wrap"><table className="t stackable">
          <thead><tr>{columns.map((c) => <th key={c.key}>{c.label}</th>)}<th>Actions</th></tr></thead>
          <tbody>{res.data.items.map((r: any) => (
            <tr key={r.id}>{columns.map((c) => <td key={c.key} data-label={c.label}>{c.render ? c.render(r) : String(r[c.key] ?? "—")}</td>)}
              <td className="actions" data-label="Actions"><button className="btn btn-ghost btn-sm" onClick={() => setEditing(r)} aria-label={`Edit ${nameOf(r)}`}><Pencil size={14} /> Edit</button>{" "}
                <button className="btn btn-ghost btn-sm" onClick={() => setDeleting(r)} aria-label={`Delete ${nameOf(r)}`}><Trash2 size={14} /> Delete</button></td></tr>))}</tbody></table></div>))}
      {res.data && <Pager page={page} pageSize={15} total={res.data.total} onPage={setPage} />}
      {editing && <FormModal noun={noun} fields={fields} item={editing} writePath={writePath} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); res.reload(); }} />}
      {deleting && <ConfirmDialog title={`Delete ${noun.toLowerCase()}?`} busy={busy} onConfirm={del} onCancel={() => setDeleting(null)}>
        <p>You are about to delete <strong>{nameOf(deleting)}</strong>. This cannot be undone and will be reflected in passenger search and analytics immediately.</p></ConfirmDialog>}
    </div>
  );
}

function FormModal({ noun, fields, item, writePath, onClose, onSaved }: { noun: string; fields: Field[]; item: any; writePath: string; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const isNew = !item.id;
  const [v, setV] = useState<Record<string, any>>(() => Object.fromEntries(fields.map((f) => [f.key, item[f.key] ?? f.default ?? (f.type === "bool" ? false : "")])));
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const opts = fields.filter((f) => f.type === "select").map((f) => ({ f, data: useAsync(() => api.get(f.optionsPath!, { page_size: 200 }), [f.optionsPath]) }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const body: Record<string, any> = {};
    for (const f of fields) {
      const raw = v[f.key];
      if (f.required && (raw === "" || raw === null || raw === undefined)) { setErr(`${f.label} is required.`); return; }
      body[f.key] = f.type === "number" || f.type === "select" ? (raw === "" ? null : Number(raw)) : f.type === "bool" ? !!raw : raw === "" ? null : raw;
    }
    setBusy(true); setErr(null);
    try {
      if (isNew) await api.post(writePath, body); else await api.put(`${writePath}/${item.id}`, body);
      toast.success(`${noun} ${isNew ? "created" : "updated"}.`);
      onSaved();
    } catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <Modal title={`${isNew ? "Add" : "Edit"} ${noun.toLowerCase()}`} onClose={onClose}>
      <form className="stack" onSubmit={submit} noValidate>
        {err && <div className="notice error" role="alert"><p>{err}</p></div>}
        {fields.map((f) => {
          const id = `f-${f.key}`;
          if (f.type === "bool") return <label key={f.key} className="check"><input type="checkbox" checked={!!v[f.key]} onChange={(e) => setV({ ...v, [f.key]: e.target.checked })} /> {f.label}</label>;
          const sel = opts.find((o) => o.f.key === f.key);
          return (
            <div className="field" key={f.key}><label htmlFor={id}>{f.label}{f.required ? " *" : ""}</label>
              {f.type === "select" ? (
                <select id={id} className="input" value={v[f.key]} onChange={(e) => setV({ ...v, [f.key]: e.target.value })}>
                  <option value="">Choose…</option>{sel?.data.data?.items.map((o: any) => <option key={o.id} value={o.id}>{f.optionLabel ? f.optionLabel(o) : o.name}</option>)}</select>
              ) : <input id={id} className="input" type={f.type === "number" ? "number" : f.type === "time" ? "time" : "text"} step={f.step} value={v[f.key] ?? ""} onChange={(e) => setV({ ...v, [f.key]: e.target.value })} />}
              {f.help && <span className="hint">{f.help}</span>}</div>);
        })}
        <div className="row" style={{ justifyContent: "flex-end" }}><button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-dark" disabled={busy}>{busy ? "Saving…" : "Save"}</button></div>
      </form>
    </Modal>
  );
}
