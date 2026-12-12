import { Link } from "react-router-dom";
import { CheckCircle2, AlertTriangle, Info, XCircle } from "lucide-react";
import { api } from "../../services/api";
import { useAsync } from "../../hooks/useAsync";
import { DemoNotice, ErrorNotice, Skeleton } from "../../components/ui";
import { fmtStamp } from "../../services/format";

const ICON: any = { pass: <CheckCircle2 size={18} color="#2d6a1f" />, error: <XCircle size={18} color="#b3261e" />, warning: <AlertTriangle size={18} color="#8a5a00" />, info: <Info size={18} color="#285f93" /> };

export default function Dashboard() {
  const ov = useAsync(() => api.get("/admin/overview"), []);
  const q = useAsync(() => api.get("/admin/quality"), []);
  const d = ov.data;
  return (
    <div className="stack">
      <div><h1 style={{ fontSize: "2.2rem", marginBottom: 4 }}>Admin Control Centre</h1><p className="muted" style={{ margin: 0 }}>Manage transportation data. Changes appear in passenger search and analytics immediately.</p></div>
      {ov.error && <ErrorNotice message={ov.error} />}
      {!d ? <Skeleton h={120} r={20} /> : (
        <>
          <DemoNotice meta={{ is_demo: d.dataset.is_demo, updated_at: d.dataset.updated_at }} />
          <div className="grid grid-4 light">{Object.entries(d.dataset.counts).map(([k, v]) => <div className="card" key={k}><div className="kpi"><b className="tnum">{v as number}</b><span style={{ textTransform: "capitalize" }}>{k}</span></div></div>)}</div>
          <div className="grid grid-2">
            <div className="card"><h3>Data quality</h3>
              <div className="row"><span className="badge badge-err">{d.quality.errors} errors</span><span className="badge badge-demo">{d.quality.warnings} warnings</span><span className="badge">{d.quality.info} notes</span><span className="badge badge-ok">{d.quality.passed} checks passed</span></div>
              <p className="hint" style={{ marginTop: 10 }}>{d.records_checked} records checked. Dataset source: {d.dataset.source}</p>
              <Link to="/admin/import" className="btn btn-ghost btn-sm">Import data</Link></div>
            <div className="card"><h3>Recent imports</h3>
              {d.recent_imports.length === 0 ? <p className="muted">No imports yet.</p> : d.recent_imports.map((i: any) => (
                <div key={i.id} className="qrow"><span className={`badge ${i.status === "committed" ? "badge-ok" : "badge-err"}`}>{i.status}</span><div><strong>{i.entity}</strong> · {i.filename}<div className="hint">{fmtStamp(i.created_at)} · {i.rows_valid}/{i.rows_total} valid rows</div></div></div>))}
              <Link to="/admin/history" className="link-btn">Full history</Link></div>
          </div>
        </>)}
      <div className="card"><h3>Quality checks</h3>
        {q.data?.checks.map((c: any) => (
          <div key={c.id} className="qrow">{ICON[c.status]}<div style={{ flex: 1 }}><strong>{c.title}</strong> <span className="muted tnum">{c.count ? `· ${c.count}` : ""}</span>
            {c.count > 0 && <div className="hint">{c.help} Examples: {c.details.slice(0, 5).join(", ")}</div>}</div></div>))}
        {q.loading && <Skeleton h={160} />}</div>
    </div>
  );
}
