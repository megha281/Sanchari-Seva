import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Bookmark, GitCompare, FilterX, SearchX } from "lucide-react";
import JourneyForm from "../components/JourneyForm";
import { LegRow, JourneyCard } from "../components/Journey";
import { DemoNotice, EmptyState, ErrorNotice, Modal, PageHead, SkeletonList, Pager } from "../components/ui";
import { api } from "../services/api";
import { useAsync } from "../hooks/useAsync";
import { useTravelData } from "../hooks/useTravelData";
import { fmtDuration, fmtInr } from "../services/format";
import { localizePlace, useLanguage } from "../hooks/useLanguage";

export default function Search() {
  const { language, t } = useLanguage();
  const [sp, setSp] = useSearchParams();
  const td = useTravelData();
  const types = useAsync(() => api.get("/service-types"), []);
  const [picked, setPicked] = useState<any[]>([]);
  const [showCompare, setShowCompare] = useState(false);
  const p = Object.fromEntries(sp.entries());
  const ready = !!(p.source && p.destination);
  const page = Number(p.page || 1);
  const query = { source: p.source, destination: p.destination, date: p.date, period: p.period, after: p.after, service_type: p.service_type,
    max_duration: p.max_duration, direct_only: p.direct_only !== "0", sort: p.sort || "departure", page, page_size: 15 };
  const res = useAsync(() => (ready ? api.get("/search", { ...query, direct_only: query.direct_only ? "true" : "false" }) : Promise.resolve(null)), [sp.toString()]);

  const set = (patch: Record<string, string | undefined>, resetPage = true) => {
    const n = new URLSearchParams(sp);
    Object.entries(patch).forEach(([k, v]) => (v ? n.set(k, v) : n.delete(k)));
    if (resetPage) n.delete("page");
    setSp(n);
  };
  const submit = (v: any) => {
    td.addRecent({ source: v.source, destination: v.destination, travel_date: v.date || null, period: v.period || null });
    set({ source: v.source, destination: v.destination, date: v.date, period: v.period });
  };
  const clear = () => set({ period: undefined, after: undefined, service_type: undefined, max_duration: undefined, direct_only: undefined, sort: undefined, date: undefined });
  const hasFilters = ["period", "after", "service_type", "max_duration", "direct_only", "date"].some((k) => p[k]);
  useEffect(() => setPicked([]), [p.source, p.destination]);
  const toggle = (leg: any) => setPicked((x) => (x.find((l) => l.schedule_id === leg.schedule_id) ? x.filter((l) => l.schedule_id !== leg.schedule_id) : x.length >= 3 ? x : [...x, leg]));
  const items: any[] = res.data?.items || [];
  const best = useMemo(() => (picked.length ? Math.min(...picked.map((l) => l.duration_min)) : 0), [picked]);

  return (
    <>
      <PageHead title="Search buses" action={<Link to="/saved" className="btn btn-ghost btn-sm"><Bookmark size={16} /> {t("Saved routes")}</Link>}>
        Results come from the stored routes, stops and timetable. Fares are shown only when recorded.
      </PageHead>
      <div className="wrap stack">
        <JourneyForm initial={{ source: p.source || "", destination: p.destination || "", date: p.date || "", period: p.period || "" }} onSubmit={submit} busy={res.loading && ready} />
        <div className="card" aria-label={t("Filters")}>
          <div className="jform-row" style={{ marginTop: 0 }}>
            <div className="field"><label htmlFor="f-after">{t("Depart after")}</label><input id="f-after" type="time" className="input" value={p.after || ""} onChange={(e) => set({ after: e.target.value })} /></div>
            <div className="field"><label htmlFor="f-type">{t("Service type")}</label>
              <select id="f-type" className="input" value={p.service_type || ""} onChange={(e) => set({ service_type: e.target.value })}>
                <option value="">{t("All types")}</option>{types.data?.items.map((type: any) => <option key={type.name}>{t(type.name)}</option>)}
              </select></div>
            <div className="field"><label htmlFor="f-dur">{t("Max journey duration")}</label>
              <select id="f-dur" className="input" value={p.max_duration || ""} onChange={(e) => set({ max_duration: e.target.value })}>
                <option value="">{t("No limit")}</option>{[120, 180, 240, 360, 480].map((m) => <option key={m} value={m}>{fmtDuration(m)}</option>)}
              </select></div>
            <div className="field"><label htmlFor="f-sort">{t("Sort by")}</label>
              <select id="f-sort" className="input" value={p.sort || "departure"} onChange={(e) => set({ sort: e.target.value }, false)}>
                <option value="departure">{t("Departure time")}</option><option value="duration">{t("Journey duration")}</option><option value="fare">{t("Fare (where available)")}</option>
              </select></div>
            <label className="check"><input type="checkbox" checked={p.direct_only !== "0"} onChange={(e) => set({ direct_only: e.target.checked ? undefined : "0" })} /> {t("Direct services only")}</label>
            <button className="btn btn-ghost" onClick={clear} disabled={!hasFilters}><FilterX size={16} /> {t("Clear filters")}</button>
          </div>
        </div>

        {!ready && <EmptyState title="Where to?" icon={<SearchX size={36} />}>Choose a starting point and destination to see the services recorded between them.</EmptyState>}
        {ready && res.loading && <SkeletonList n={3} />}
        {ready && res.error && <ErrorNotice message={res.error} />}
        {ready && res.data && !res.loading && (
          <section aria-live="polite">
            <div className="row between" style={{ marginBottom: 14 }}>
              <h2 style={{ fontSize: "1.6rem", margin: 0 }}>{localizePlace(res.data.query.source, language)} to {localizePlace(res.data.query.destination, language)} <span className="muted tnum" style={{ fontWeight: 500 }}>· {res.data.total} result{res.data.total === 1 ? "" : "s"}</span></h2>
              <DemoNotice meta={res.data.dataset} />
            </div>
            {items.length === 0 ? (
              <EmptyState title="No matching services">No services in the dataset match these filters. Try clearing filters{p.direct_only !== "0" ? ", allowing connections," : ""} or searching the reverse direction.
                <div className="row" style={{ justifyContent: "center", marginTop: 14 }}>
                  {hasFilters && <button className="btn btn-ghost" onClick={clear}>{t("Clear filters")}</button>}
                  <button className="btn btn-ghost" onClick={() => set({ source: p.destination, destination: p.source })}>{t("Search")} {localizePlace(p.destination, language)} to {localizePlace(p.source, language)}</button>
                </div></EmptyState>
            ) : (
              <div className="stack">{items.map((l) => <LegRow key={l.schedule_id} leg={l} selected={!!picked.find((x) => x.schedule_id === l.schedule_id)} onCompare={toggle} />)}</div>
            )}
            {res.data.connections?.length > 0 && (
              <div className="stack" style={{ marginTop: 28 }}>
                <h3>Connecting options</h3>
                <p className="muted">Single-transfer journeys derived from listed times. Connections are not guaranteed.</p>
                {res.data.connections.map((j: any) => <JourneyCard key={j.id} journey={j} compact />)}
              </div>
            )}
            <Pager page={page} pageSize={15} total={res.data.total} onPage={(n) => set({ page: String(n) }, false)} />
          </section>
        )}
      </div>

      {picked.length > 0 && (
        <div style={{ position: "sticky", bottom: 12, zIndex: 20 }} className="wrap">
          <div className="card row between" style={{ background: "var(--midnight)", color: "var(--ivory)", padding: "12px 18px" }}>
            <span>{picked.length} selected for comparison (max 3)</span>
            <div className="row"><button className="btn btn-ghost btn-sm" onClick={() => setPicked([])}>Clear</button>
              <button className="btn btn-primary btn-sm" disabled={picked.length < 2} onClick={() => setShowCompare(true)}><GitCompare size={16} /> Compare</button></div>
          </div>
        </div>
      )}
      {showCompare && (
        <Modal title="Compare services" onClose={() => setShowCompare(false)} wide>
          <div className="table-wrap"><table className="t">
            <thead><tr><th></th>{picked.map((l) => <th key={l.schedule_id}>{l.service_no}</th>)}</tr></thead>
            <tbody>
              {([["Type", (l: any) => l.service_type], ["Departs", (l: any) => l.departure], ["Arrives", (l: any) => l.arrival + (l.arrives_next_day ? " (+1)" : "")],
                ["Duration", (l: any) => <>{fmtDuration(l.duration_min)}{l.duration_min === best ? " ✓ shortest" : ""}</>], ["Stops between", (l: any) => l.intermediate_stops.length],
                ["Runs", (l: any) => l.operating_days], ["Fare", (l: any) => fmtInr(l.fare_inr) || "Not recorded"]] as [string, (l: any) => any][]).map(([label, fn]) => (
                <tr key={label}><th scope="row">{label}</th>{picked.map((l) => <td key={l.schedule_id}>{fn(l)}</td>)}</tr>
              ))}
            </tbody></table></div>
        </Modal>
      )}
    </>
  );
}
