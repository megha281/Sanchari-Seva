import { FormEvent, useState } from "react";
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2, X } from "lucide-react";
import { api } from "../../services/api";
import { useAsync, useDebounced } from "../../hooks/useAsync";
import { useToast } from "../../hooks/useToast";
import { ConfirmDialog, EmptyState, ErrorNotice, Modal, Pager, SkeletonList } from "../../components/ui";

type RS = { stop_id: number | ""; distance_from_start_km: string; offset_minutes: string };

export default function RoutesAdmin() {
  const toast = useToast();
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const dq = useDebounced(q, 250);
  const res = useAsync(() => api.get("/routes", { q: dq, page, page_size: 12 }), [dq, page]);
  const [edit, setEdit] = useState<any | null>(null);
  const [del, setDel] = useState<any | null>(null);
  return (
    <div className="stack">
      <div className="row between"><div><h1 style={{ fontSize: "2.2rem", marginBottom: 4 }}>Routes</h1><p className="muted" style={{ margin: 0 }}>A route has a source, destination and an ordered stop list. Deleting a route removes its services, schedules and fares.</p></div>
        <button className="btn btn-primary" onClick={() => setEdit({})}><Plus size={18} /> Add route</button></div>
      <div className="field" style={{ maxWidth: 380 }}><label htmlFor="rq">Search</label><input id="rq" className="input" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} /></div>
      {res.loading && <SkeletonList n={4} h={48} />}{res.error && <ErrorNotice message={res.error} />}
      {res.data && !res.loading && (res.data.items.length === 0 ? <EmptyState title="No routes">Add a route or import a CSV.</EmptyState> : (
        <div className="table-wrap"><table className="t stackable"><thead><tr><th>Code</th><th>From</th><th>To</th><th>Distance</th><th>Stops</th><th>Services</th><th>Demo</th><th>Actions</th></tr></thead>
          <tbody>{res.data.items.map((r: any) => (
            <tr key={r.id}><td data-label="Code">{r.code}</td><td data-label="From">{r.source}</td><td data-label="To">{r.destination}</td><td data-label="Distance">{r.distance_km ?? "—"}</td><td data-label="Stops">{r.stop_count}</td><td data-label="Services">{r.service_count}</td>
              <td data-label="Demo">{r.is_demo ? "Yes" : "No"}</td>
              <td className="actions" data-label="Actions"><button className="btn btn-ghost btn-sm" onClick={() => setEdit(r)} aria-label={`Edit ${r.code}`}><Pencil size={14} /> Edit</button>{" "}
                <button className="btn btn-ghost btn-sm" onClick={() => setDel(r)} aria-label={`Delete ${r.code}`}><Trash2 size={14} /> Delete</button></td></tr>))}</tbody></table></div>))}
      {res.data && <Pager page={page} pageSize={12} total={res.data.total} onPage={setPage} />}
      {edit && <RouteForm route={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); res.reload(); }} />}
      {del && <ConfirmDialog title="Delete route?" onCancel={() => setDel(null)} onConfirm={async () => { try { await api.del(`/admin/routes/${del.id}`); toast.success("Route deleted."); res.reload(); } catch (e: any) { toast.error(e.message); } setDel(null); }}>
        <p>Delete <strong>{del.code}</strong> ({del.source} to {del.destination}) together with its <strong>{del.service_count}</strong> service(s), their schedules and fares? This cannot be undone.</p></ConfirmDialog>}
    </div>
  );
}

function RouteForm({ route, onClose, onSaved }: { route: any; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const isNew = !route.id;
  const stops = useAsync(() => api.get("/stops", { page_size: 200 }), []);
  const detail = useAsync(() => (isNew ? Promise.resolve(null) : api.get(`/routes/${route.id}`)), [route.id]);
  const [code, setCode] = useState(route.code || "");
  const [dist, setDist] = useState(route.distance_km ?? "");
  const [demo, setDemo] = useState(!!route.is_demo);
  const [rows, setRows] = useState<RS[] | null>(isNew ? [{ stop_id: "", distance_from_start_km: "0", offset_minutes: "0" }, { stop_id: "", distance_from_start_km: "", offset_minutes: "" }] : null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const list: RS[] = rows ?? (detail.data ? detail.data.stops.map((s: any) => ({ stop_id: s.stop_id, distance_from_start_km: s.distance_from_start_km ?? "", offset_minutes: s.offset_minutes ?? "" })) : []);
  const upd = (i: number, patch: Partial<RS>) => setRows(list.map((r, k) => (k === i ? { ...r, ...patch } : r)));
  const move = (i: number, d: number) => { const n = [...list]; const j = i + d; if (j < 0 || j >= n.length) return; [n[i], n[j]] = [n[j], n[i]]; setRows(n); };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!code.trim()) return setErr("Route code is required.");
    if (list.length < 2 || list.some((r) => r.stop_id === "")) return setErr("Choose a stop for every row (at least two).");
    const body = { code: code.trim(), source_stop_id: Number(list[0].stop_id), destination_stop_id: Number(list[list.length - 1].stop_id), distance_km: dist === "" ? null : Number(dist), is_demo: demo,
      stops: list.map((r) => ({ stop_id: Number(r.stop_id), distance_from_start_km: r.distance_from_start_km === "" ? null : Number(r.distance_from_start_km), offset_minutes: r.offset_minutes === "" ? null : Number(r.offset_minutes) })) };
    setBusy(true); setErr(null);
    try { if (isNew) await api.post("/admin/routes", body); else await api.put(`/admin/routes/${route.id}`, body); toast.success(`Route ${isNew ? "created" : "updated"}.`); onSaved(); }
    catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <Modal title={isNew ? "Add route" : `Edit ${route.code}`} onClose={onClose} wide>
      <form className="stack" onSubmit={submit} noValidate>
        {err && <div className="notice error" role="alert"><p>{err}</p></div>}
        <div className="grid grid-3">
          <div className="field"><label htmlFor="rc">Route code *</label><input id="rc" className="input" value={code} onChange={(e) => setCode(e.target.value)} /></div>
          <div className="field"><label htmlFor="rd">Total distance (km)</label><input id="rd" className="input" type="number" min={0} step="any" value={dist} onChange={(e) => setDist(e.target.value)} /></div>
          <label className="check" style={{ alignSelf: "end" }}><input type="checkbox" checked={demo} onChange={(e) => setDemo(e.target.checked)} /> Demonstration record</label>
        </div>
        <h3 style={{ marginBottom: 0 }}>Ordered stops</h3>
        <p className="hint" style={{ margin: 0 }}>The first stop is the source and the last is the destination. Distances and minutes from the first stop must not decrease.</p>
        {!detail.loading || isNew ? list.map((r, i) => (
          <div key={i} className="stop-edit">
            <div className="field"><label htmlFor={`s${i}`}>Stop {i + 1}</label>
              <select id={`s${i}`} className="input" value={r.stop_id} onChange={(e) => upd(i, { stop_id: e.target.value === "" ? "" : Number(e.target.value) })}><option value="">Choose…</option>{stops.data?.items.map((s: any) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
            <div className="field"><label htmlFor={`k${i}`}>km</label><input id={`k${i}`} className="input" type="number" min={0} step="any" value={r.distance_from_start_km} onChange={(e) => upd(i, { distance_from_start_km: e.target.value })} /></div>
            <div className="field"><label htmlFor={`m${i}`}>min</label><input id={`m${i}`} className="input" type="number" min={0} value={r.offset_minutes} onChange={(e) => upd(i, { offset_minutes: e.target.value })} /></div>
            <div className="row" style={{ gap: 4 }}>
              <button type="button" className="btn btn-ghost btn-icon" onClick={() => move(i, -1)} aria-label={`Move stop ${i + 1} up`}><ArrowUp size={16} /></button>
              <button type="button" className="btn btn-ghost btn-icon" onClick={() => move(i, 1)} aria-label={`Move stop ${i + 1} down`}><ArrowDown size={16} /></button>
              <button type="button" className="btn btn-ghost btn-icon" onClick={() => setRows(list.filter((_, k) => k !== i))} aria-label={`Remove stop ${i + 1}`} disabled={list.length <= 2}><X size={16} /></button>
            </div></div>)) : <SkeletonList n={3} h={48} />}
        <div><button type="button" className="btn btn-ghost btn-sm" onClick={() => setRows([...list.slice(0, -1), { stop_id: "", distance_from_start_km: "", offset_minutes: "" }, list[list.length - 1]])}><Plus size={14} /> Add intermediate stop</button></div>
        <div className="row" style={{ justifyContent: "flex-end" }}><button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-dark" disabled={busy}>{busy ? "Saving…" : "Save route"}</button></div>
      </form>
    </Modal>
  );
}
