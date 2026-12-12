import { useState } from "react";
import { api } from "../../services/api";
import { useAsync } from "../../hooks/useAsync";
import { EmptyState, ErrorNotice, Modal, Pager, SkeletonList } from "../../components/ui";
import { fmtStamp } from "../../services/format";

export default function History() {
  const [page, setPage] = useState(1);
  const res = useAsync(() => api.get("/admin/imports", { page, page_size: 12 }), [page]);
  const [sel, setSel] = useState<any | null>(null);
  const open = async (id: number) => setSel(await api.get(`/admin/imports/${id}`));
  return (
    <div className="stack">
      <div><h1 style={{ fontSize: "2.2rem", marginBottom: 4 }}>Dataset history</h1><p className="muted" style={{ margin: 0 }}>Every import attempt, including rejected files.</p></div>
      {res.loading && <SkeletonList n={4} h={48} />}{res.error && <ErrorNotice message={res.error} />}
      {res.data && (res.data.items.length === 0 ? <EmptyState title="No imports yet">Imports you run will be listed here.</EmptyState> : (
        <div className="table-wrap"><table className="t stackable"><thead><tr><th>When</th><th>Dataset</th><th>File</th><th>Status</th><th>Rows</th><th>Created / updated</th><th></th></tr></thead>
          <tbody>{res.data.items.map((i: any) => (
            <tr key={i.id}><td data-label="When">{fmtStamp(i.created_at)}</td><td data-label="Dataset">{i.entity}</td><td data-label="File">{i.filename}</td>
              <td data-label="Status"><span className={`badge ${i.status === "committed" ? "badge-ok" : "badge-err"}`}>{i.status}</span></td>
              <td data-label="Rows" className="tnum">{i.rows_valid}/{i.rows_total} valid</td><td data-label="Created / updated" className="tnum">{i.rows_created} / {i.rows_updated}</td>
              <td><button className="btn btn-ghost btn-sm" onClick={() => open(i.id)}>Details</button></td></tr>))}</tbody></table></div>))}
      {res.data && <Pager page={page} pageSize={12} total={res.data.total} onPage={setPage} />}
      {sel && <Modal title={`Import #${sel.id}: ${sel.entity}`} onClose={() => setSel(null)} wide>
        <p>{sel.filename} · {fmtStamp(sel.created_at)} · {sel.status}</p>
        {sel.errors.length === 0 ? <p className="muted">No validation problems were recorded.</p> :
          <div className="table-wrap"><table className="t"><thead><tr><th>Row</th><th>Field</th><th>Problem</th></tr></thead><tbody>{sel.errors.map((e: any, i: number) => <tr key={i}><td>{e.row ?? "—"}</td><td>{e.field ?? "—"}</td><td>{e.message}</td></tr>)}</tbody></table></div>}
      </Modal>}
    </div>
  );
}
