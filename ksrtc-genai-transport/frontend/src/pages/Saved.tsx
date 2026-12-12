import { Link } from "react-router-dom";
import { Bookmark, History, Trash2, Search as SearchIcon } from "lucide-react";
import { useTravelData } from "../hooks/useTravelData";
import { useToast } from "../hooks/useToast";
import { EmptyState, PageHead } from "../components/ui";
import { localizePlace, useLanguage } from "../hooks/useLanguage";

export default function Saved() {
  const { language, t } = useLanguage();
  const td = useTravelData();
  const toast = useToast();
  const q = (s: string, d: string, extra: Record<string, string> = {}) => `/search?${new URLSearchParams({ source: s, destination: d, ...extra })}`;
  return (
    <>
      <PageHead title="Saved routes">{t("Stored in your account when signed in, otherwise on this device only.")}</PageHead>
      <div className="wrap stack" style={{ paddingBottom: 56 }}>
        {td.persisted === "this device" && <div className="notice info"><p>{t("You are browsing as a guest.")} <Link to="/login">{t("Sign in")}</Link> {t("to keep saved routes and recent searches across devices.")}</p></div>}
        <h2 style={{ fontSize: "1.6rem" }}>{t("Saved journeys")}</h2>
        {td.saved.length === 0 ? <EmptyState icon={<Bookmark size={36} />} title={t("Nothing saved yet")} action={<Link className="btn btn-dark" to="/search">{t("Search buses")}</Link>}>{t("Use “Save” on any search result to keep it here.")}</EmptyState> : (
          <div className="grid grid-2">{td.saved.map((s) => (
            <div key={s.id} className="card">
              <h3 style={{ marginBottom: 4 }}>{localizePlace(s.source, language)} to {localizePlace(s.destination, language)}</h3>
              <p className="muted">{s.service_no ? `${t("Service")} ${s.service_no}` : t("Any service")}{s.label ? ` · ${s.label}` : ""}</p>
              <div className="row">
                <Link className="btn btn-dark btn-sm" to={q(s.source, s.destination)}><SearchIcon size={14} /> {t("Search again")}</Link>
                <button className="btn btn-ghost btn-sm" onClick={async () => { try { await td.removeSaved(s.id); toast.success(t("Removed.")); } catch (e: any) { toast.error(e.message); } }} aria-label={`${t("Remove")} ${s.source} to ${s.destination}`}><Trash2 size={14} /> {t("Remove")}</button>
              </div></div>))}</div>)}
        <div className="row between" style={{ marginTop: 24 }}><h2 style={{ fontSize: "1.6rem", margin: 0 }}>{t("Recent searches")}</h2>
          {td.recent.length > 0 && <button className="btn btn-ghost btn-sm" onClick={() => td.clearRecent()}>{t("Clear history")}</button>}</div>
        {td.recent.length === 0 ? <EmptyState icon={<History size={36} />} title={t("No recent searches")}>{t("Your latest searches will appear here so you can repeat them.")}</EmptyState> : (
          <div className="stack">{td.recent.map((r) => (
            <div key={r.id} className="card row between" style={{ padding: 16 }}>
              <span><strong>{localizePlace(r.source, language)} to {localizePlace(r.destination, language)}</strong> <span className="muted">{r.travel_date || ""} {r.period || ""}</span></span>
              <Link className="btn btn-ghost btn-sm" to={q(r.source, r.destination, { ...(r.travel_date ? { date: r.travel_date } : {}), ...(r.period ? { period: r.period } : {}) })}>{t("Repeat search")}</Link>
            </div>))}</div>)}
      </div>
    </>
  );
}
