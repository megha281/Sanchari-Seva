import { cloneElement, isValidElement, ReactNode, useEffect, useRef } from "react";
import { AlertTriangle, Info, SearchX, ChevronLeft, ChevronRight, X } from "lucide-react";
import { fmtStamp } from "../services/format";
import { useLanguage } from "../hooks/useLanguage";

function translateNode(node: ReactNode, translate: (text: string) => string): ReactNode {
  if (typeof node === "string") return translate(node);
  if (Array.isArray(node)) return node.map((child) => translateNode(child, translate));
  if (isValidElement<{ children?: ReactNode }>(node) && node.props.children) {
    return cloneElement(node, undefined, translateNode(node.props.children, translate));
  }
  return node;
}

export function Skeleton({ h = 20, w = "100%", r }: { h?: number; w?: number | string; r?: number }) {
  return <div className="skel" style={{ height: h, width: w, borderRadius: r }} aria-hidden="true" />;
}
export function SkeletonList({ n = 3, h = 120 }: { n?: number; h?: number }) {
  const { t } = useLanguage();
  return <div className="stack" role="status" aria-label={t("Loading")}>{Array.from({ length: n }, (_, i) => <Skeleton key={i} h={h} r={20} />)}</div>;
}
export function EmptyState({ icon, title, children, action }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  const { t } = useLanguage();
  return (
    <div className="empty">
      {icon ?? <SearchX size={36} />}
      <h3>{t(title)}</h3>
      {children && <p>{translateNode(children, t)}</p>}
      {action}
    </div>
  );
}
export function Notice({ kind = "warn", children }: { kind?: "warn" | "info" | "error"; children: ReactNode }) {
  const { t } = useLanguage();
  return (
    <div className={`notice ${kind === "warn" ? "" : kind}`} role={kind === "error" ? "alert" : undefined}>
      {kind === "info" ? <Info size={18} /> : <AlertTriangle size={18} />}
      <div>{translateNode(children, t)}</div>
    </div>
  );
}
export const ErrorNotice = ({ message }: { message: string }) => <Notice kind="error"><p>{message}</p></Notice>;

export function DemoNotice({ meta }: { meta?: { is_demo?: boolean; updated_at?: string | null; source?: string } | null }) {
  if (!meta) return null;
  return (
    <div className="row" style={{ gap: 10 }}>
      <span className="hint">
        {meta.is_demo ? "Illustrative records, not verified current KSRTC operating information. " : ""}
        {meta.updated_at ? `Dataset updated ${fmtStamp(meta.updated_at)}.` : "Dataset update time unknown."}
      </span>
    </div>
  );
}

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const { t } = useLanguage();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("keydown", key); prev?.focus?.(); };
  }, [onClose]);
  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? "wide" : ""}`} role="dialog" aria-modal="true" aria-label={t(title)} tabIndex={-1} ref={ref}>
        <div className="row between" style={{ marginBottom: 12 }}>
          <h2 style={{ fontSize: "1.5rem", margin: 0 }}>{t(title)}</h2>
          <button className="btn btn-ghost btn-icon" onClick={onClose} aria-label="Close dialog"><X size={18} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function ConfirmDialog({ title, children, confirmLabel = "Delete", busy, onConfirm, onCancel }:
  { title: string; children: ReactNode; confirmLabel?: string; busy?: boolean; onConfirm: () => void; onCancel: () => void }) {
  return (
    <Modal title={title} onClose={onCancel}>
      <div>{children}</div>
      <div className="row" style={{ marginTop: 20, justifyContent: "flex-end" }}>
        <button className="btn btn-ghost" onClick={onCancel}>Cancel</button>
        <button className="btn btn-danger" onClick={onConfirm} disabled={busy}>{busy ? "Working…" : confirmLabel}</button>
      </div>
    </Modal>
  );
}

export function Pager({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (p: number) => void }) {
  const { t } = useLanguage();
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total ? (page - 1) * pageSize + 1 : 0;
  return (
    <nav className="pager" aria-label={t("Pagination")}>
      <span className="hint tnum">{from}–{Math.min(total, page * pageSize)} of {total}</span>
      <div className="row">
        <button className="btn btn-ghost btn-sm" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label={t("Previous page")}><ChevronLeft size={16} /> {t("Prev")}</button>
        <span className="tnum">{t("Page")} {page} / {pages}</span>
        <button className="btn btn-ghost btn-sm" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label={t("Next page")}>{t("Next")} <ChevronRight size={16} /></button>
      </div>
    </nav>
  );
}

export function Tabs({ tabs, value, onChange }: { tabs: { id: string; label: string }[]; value: string; onChange: (id: string) => void }) {
  const { t: translate } = useLanguage();
  return (
    <div className="tabs" role="tablist">
      {tabs.map((t) => (
        <button key={t.id} role="tab" className="tab" aria-selected={value === t.id} onClick={() => onChange(t.id)}>{translate(t.label)}</button>
      ))}
    </div>
  );
}

export function PageHead({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  const { t } = useLanguage();
  return (
    <div className="page-head wrap">
      <div className="row between">
        <h1>{t(title)}</h1>
        {action}
      </div>
      {children && <p>{translateNode(children, t)}</p>}
    </div>
  );
}
