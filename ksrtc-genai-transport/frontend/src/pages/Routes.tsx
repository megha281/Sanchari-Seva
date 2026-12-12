import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, Search } from "lucide-react";
import { api } from "../services/api";
import { useAsync, useDebounced } from "../hooks/useAsync";
import { DemoNotice, EmptyState, ErrorNotice, PageHead, Pager, SkeletonList, Skeleton, Tabs } from "../components/ui";
import { RouteMap, Timeline } from "../components/RouteViz";
import { JourneyCard } from "../components/Journey";
import { fmtDuration, fmtInr } from "../services/format";
import { canonicalPlace, localizePlace, useLanguage } from "../hooks/useLanguage";

export function RouteList() {
  const { language, t } = useLanguage();
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState("code");
  const dq = useDebounced(q, 250);
  const res = useAsync(() => api.get("/routes", { q: canonicalPlace(dq, language), page, page_size: 9, sort }), [dq, page, sort, language]);
  return (
    <>
      <PageHead title="Route Explorer">Browse every route in the dataset, then open one to see its ordered stops, services and alternatives.</PageHead>
      <div className="wrap stack" style={{ paddingBottom: 56 }}>
        <div className="row">
          <div className="field" style={{ flex: "1 1 260px" }}><label htmlFor="rq">{t("Search routes")}</label>
            <input id="rq" className="input" placeholder={t("Route code, source or destination")} value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} /></div>
          <div className="field"><label htmlFor="rs">{t("Sort")}</label>
            <select id="rs" className="input" value={sort} onChange={(e) => setSort(e.target.value)}><option value="code">{t("Route code")}</option><option value="source">{t("Source")}</option><option value="destination">{t("Destination")}</option><option value="distance">{t("Distance")}</option></select></div>
        </div>
        {res.loading && <SkeletonList n={3} h={110} />}
        {res.error && <ErrorNotice message={res.error} />}
        {res.data && !res.loading && (res.data.items.length === 0 ? <EmptyState icon={<Search size={36} />} title="No routes found">Try a different search term.</EmptyState> : (
          <div className="grid grid-3">
            {res.data.items.map((r: any) => (
              <Link key={r.id} to={`/routes/${r.id}`} className="route-tile">
                <div className="row between"><span className="badge">{r.code}</span></div>
                <div className="rt-line"><b /><i /><b /></div>
                <h3 style={{ margin: 0 }}>{localizePlace(r.source, language)} to {localizePlace(r.destination, language)}</h3>
                <span className="muted tnum">{r.distance_km != null ? `${Math.round(r.distance_km)} km · ` : ""}{r.stop_count} {t("stops")} · {r.service_count} {t("services")}</span>
              </Link>))}
          </div>))}
        {res.data && <Pager page={page} pageSize={9} total={res.data.total} onPage={setPage} />}
      </div>
    </>
  );
}

export function RouteDetail() {
  const { language, t } = useLanguage();
  const { id } = useParams();
  const [tab, setTab] = useState("timeline");
  const res = useAsync(() => api.get(`/routes/${id}`), [id]);
  const meta = useAsync(() => api.get("/meta"), []);
  if (res.loading) return <div className="wrap section"><Skeleton h={80} /><div style={{ height: 16 }} /><Skeleton h={320} r={20} /></div>;
  if (res.error || !res.data) return <div className="wrap section"><ErrorNotice message={res.error || "Route not found."} /><p><Link to="/routes">Back to routes</Link></p></div>;
  const r = res.data;
  return (
    <>
      <div className="wrap" style={{ paddingTop: 24 }}><Link to="/routes" className="link-btn"><ArrowLeft size={14} style={{ verticalAlign: "-2px" }} /> All routes</Link></div>
      <PageHead title={`${localizePlace(r.source, language)} ${t("to")} ${localizePlace(r.destination, language)}`}>
        <span className="row"><span className="badge">{r.code}</span>
          <span className="tnum">{r.distance_km != null ? `${Math.round(r.distance_km)} km` : t("Distance not recorded")} · {r.stop_count} {t("stops")} · {r.services.length} {t("services")}</span></span>
      </PageHead>
      <div className="wrap stack" style={{ paddingBottom: 56 }}>
        <DemoNotice meta={meta.data} />
        <Tabs value={tab} onChange={setTab} tabs={[{ id: "timeline", label: "Stops & map" }, { id: "services", label: "Services & schedules" }, { id: "alt", label: `Alternatives (${r.alternatives.length})` }]} />
        {tab === "timeline" && (
          <div className="grid grid-2">
            <div className="card"><h3>{t("Ordered stops")}</h3><Timeline stops={r.stops} /></div>
            <div>{r.map_available ? <RouteMap stops={r.stops} /> : <div className="card"><h3>{t("Map unavailable")}</h3><p className="muted">{t("Coordinates are not recorded for all stops on this route, so no map is drawn.")}</p></div>}</div>
          </div>)}
        {tab === "services" && (r.services.length === 0 ? <EmptyState title="No services">No services are recorded for this route.</EmptyState> : (
          <div className="grid grid-2">
            {r.services.map((s: any) => (
              <div key={s.id} className="card">
                <div className="row between"><strong>{s.service_no}</strong><span className="badge badge-lime">{s.service_type}</span></div>
                <p className="muted" style={{ margin: "6px 0 12px" }}>{s.name} · {fmtInr(s.fare_inr) ? `${fmtInr(s.fare_inr)} full-route fare` : "fare not recorded"}</p>
                <div className="table-wrap"><table className="t"><thead><tr><th>Departs</th><th>Arrives</th><th>Duration</th><th>Runs</th></tr></thead>
                  <tbody>{s.schedules.map((x: any) => <tr key={x.id}><td className="tnum">{x.departure_time}</td><td className="tnum">{x.arrival_time}</td><td>{fmtDuration(x.duration_min)}</td><td>{x.operating_days}</td></tr>)}</tbody></table></div>
              </div>))}
          </div>))}
        {tab === "alt" && (
          <div className="stack">
            <p className="muted">{r.alternatives_note}</p>
            {r.alternatives.length === 0 ? <EmptyState title="No alternatives in the dataset">No other direct or single-transfer way to travel between these two places is recorded.</EmptyState> :
              r.alternatives.map((j: any) => <div key={j.id} className="card" style={{ padding: 16 }}><JourneyCard journey={j} compact /></div>)}
          </div>)}
      </div>
    </>
  );
}
