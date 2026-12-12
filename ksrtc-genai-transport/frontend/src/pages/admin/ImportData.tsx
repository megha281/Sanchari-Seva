import { ChangeEvent, useState } from "react";
import { Download, FileCheck2, Upload } from "lucide-react";
import { api, ApiError } from "../../services/api";
import { useToast } from "../../hooks/useToast";
import { ConfirmDialog, Notice } from "../../components/ui";

const ENTITIES: [string, string, string][] = [
  ["stops", "1. Stops", "name, code, latitude, longitude, district, is_demo"], ["routes", "2. Routes", "code, source, destination, distance_km, is_demo"],
  ["route_stops", "3. Route stops", "route_code, stop_name, sequence, distance_from_start_km, offset_minutes"], ["services", "4. Services", "service_no, name, route_code, service_type, is_demo"],
  ["schedules", "5. Schedules", "service_no, departure_time, arrival_time, operating_days"], ["fares", "6. Fares", "service_no, amount_inr, is_demo"],
];

export default function ImportData() {
  const toast = useToast();
  const [entity, setEntity] = useState("stops");
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  const [report, setReport] = useState<any | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const info = ENTITIES.find((e) => e[0] === entity)!;

  const pick = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    setReport(null); setError(null);
    if (!f) return setFile(null);
    if (f.size > 5 * 1024 * 1024) { setFile(null); return setError("File is larger than 5 MB."); }
    setFile({ name: f.name, text: await f.text() });
  };
  const preview = async () => {
    if (!file) return;
    setBusy(true); setError(null);
    try { setReport(await api.post("/admin/import/preview", { entity, filename: file.name, content: file.text })); } catch (e: any) { setReport(null); setError(e.message); } finally { setBusy(false); }
  };
  const commit = async () => {
    if (!file) return;
    setBusy(true); setConfirm(false);
    try {
      const r = await api.post("/admin/import/commit", { entity, filename: file.name, content: file.text });
      toast.success(`Imported: ${r.created} created, ${r.updated} updated.`);
      setReport(null); setFile(null);
    } catch (e: any) { if (e instanceof ApiError && e.report) setReport(e.report); toast.error(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="stack">
      <div><h1 style={{ fontSize: "2.2rem", marginBottom: 4 }}>Data import & validation</h1><p className="muted" style={{ margin: 0 }}>Upload CSV, review validation results, then commit. Nothing is written until you confirm, and a file with any invalid row is rejected entirely.</p></div>
      <Notice kind="info"><p>Import in order: stops → routes → route stops → services → schedules → fares. Existing records with the same key are updated. Importing route stops replaces the stop list of every route in the file.</p></Notice>
      <div className="card stack">
        <div className="grid grid-2">
          <div className="field"><label htmlFor="ent">Dataset</label><select id="ent" className="input" value={entity} onChange={(e) => { setEntity(e.target.value); setReport(null); }}>{ENTITIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
            <span className="hint">Columns: {info[2]}</span></div>
          <div className="field"><label htmlFor="file">CSV file (max 5 MB)</label><input id="file" className="input" type="file" accept=".csv,text/csv" onChange={pick} /></div>
        </div>
        <div className="row">
          <button className="btn btn-dark" disabled={!file || busy} onClick={preview}><FileCheck2 size={18} /> {busy ? "Checking…" : "Validate & preview"}</button>
          <button className="btn btn-ghost" onClick={() => api.download(`/admin/template/${entity}`, `${entity}-template.csv`)}><Download size={16} /> Template</button>
          <button className="btn btn-ghost" onClick={() => api.download(`/admin/export/${entity}`, `${entity}.csv`)}><Download size={16} /> Export current {entity}</button>
          <button className="btn btn-ghost" onClick={() => api.download("/admin/export-all", "ksrtc-dataset.zip")}><Download size={16} /> Export all (ZIP)</button>
        </div>
        {error && <div className="notice error" role="alert"><p>{error}</p></div>}
      </div>
      {report && (
        <div className="card stack" aria-live="polite">
          <h3 style={{ margin: 0 }}>Validation result: {report.entity}</h3>
          <div className="row"><span className="badge">{report.total_rows} rows</span><span className="badge badge-ok">{report.valid_rows} valid</span><span className={`badge ${report.error_rows ? "badge-err" : ""}`}>{report.error_rows} invalid</span>
            <span className="badge">{report.duplicate_rows} duplicates</span><span className="badge badge-ai">{report.will_create} to create</span><span className="badge badge-ai">{report.will_update} to update</span></div>
          {report.warnings.map((w: any, i: number) => <Notice key={i}><p>{w.message}</p></Notice>)}
          {report.errors.length > 0 && (
            <div className="table-wrap"><table className="t"><thead><tr><th>Row</th><th>Field</th><th>Problem</th></tr></thead>
              <tbody>{report.errors.map((e: any, i: number) => <tr key={i}><td className="tnum">{e.row ?? "—"}</td><td>{e.field ?? "—"}</td><td>{e.message}</td></tr>)}</tbody></table></div>)}
          {report.error_count > report.errors.length && <p className="hint">Showing the first {report.errors.length} of {report.error_count} problems.</p>}
          {report.sample?.length > 0 && <details><summary>Preview of valid rows</summary><pre style={{ overflow: "auto" }}>{JSON.stringify(report.sample, null, 2)}</pre></details>}
          <div className="row"><button className="btn btn-primary" disabled={!report.can_commit || busy} onClick={() => setConfirm(true)}><Upload size={18} /> Commit import</button>
            {!report.can_commit && <span className="field-error">Fix the problems above and upload the file again. Nothing has been imported.</span>}</div>
        </div>)}
      {confirm && <ConfirmDialog title="Commit import?" confirmLabel="Import now" busy={busy} onCancel={() => setConfirm(false)} onConfirm={commit}>
        <p>This will write {report?.will_create} new and update {report?.will_update} existing record(s) in <strong>{entity}</strong>. Passenger search and analytics will reflect the change immediately.</p></ConfirmDialog>}
    </div>
  );
}
