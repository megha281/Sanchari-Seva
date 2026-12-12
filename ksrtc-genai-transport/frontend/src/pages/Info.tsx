import { ReactNode, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../services/api";
import { useAsync, useDebounced } from "../hooks/useAsync";
import { DemoNotice, EmptyState, ErrorNotice, Notice, PageHead, Pager, SkeletonList, Tabs } from "../components/ui";
import { fmtDuration, fmtInr, fmtStamp } from "../services/format";
import { localizePlace, useLanguage } from "../hooks/useLanguage";

type Col = { key: string; label: string; render?: (r: any) => ReactNode; sort?: string };
const TABS: Record<string, { label: string; path: string; cols: Col[]; sorts: [string, string][]; types?: boolean; hint: string }> = {
  routes: { label: "Routes", path: "/routes", hint: "Search by code, source or destination.", sorts: [["code", "Code"], ["distance", "Distance"], ["source", "Source"], ["destination", "Destination"]],
    cols: [{ key: "code", label: "Route" }, { key: "source", label: "From" }, { key: "destination", label: "To" }, { key: "distance_km", label: "Distance", render: (r) => (r.distance_km != null ? `${r.distance_km} km` : "—") }, { key: "stop_count", label: "Stops" }, { key: "service_count", label: "Services" }] },
  stops: { label: "Stops", path: "/stops", hint: "Search by stop name or code.", sorts: [["name", "Name"], ["district", "District"]],
    cols: [{ key: "name", label: "Stop" }, { key: "district", label: "District", render: (r) => r.district || "—" }, { key: "latitude", label: "Coordinates", render: (r) => (r.latitude != null ? `${r.latitude.toFixed(3)}, ${r.longitude.toFixed(3)}` : "Not recorded") }] },
  services: { label: "Services", path: "/services", types: true, hint: "Search by service number or name.", sorts: [["service_no", "Service no."], ["type", "Type"], ["name", "Name"]],
    cols: [{ key: "service_no", label: "Service" }, { key: "service_type", label: "Type" }, { key: "route_code", label: "Route" }, { key: "source", label: "From" }, { key: "destination", label: "To" }, { key: "fare_inr", label: "Fare", render: (r) => fmtInr(r.fare_inr) || "Not recorded" }] },
  schedules: { label: "Schedules", path: "/schedules", types: true, hint: "Search by service number or name.", sorts: [["departure", "Departure"], ["duration", "Duration"], ["service", "Service"]],
    cols: [{ key: "service_no", label: "Service" }, { key: "service_type", label: "Type" }, { key: "source", label: "From" }, { key: "destination", label: "To" }, { key: "departure_time", label: "Departs" }, { key: "arrival_time", label: "Arrives" }, { key: "duration_min", label: "Duration", render: (r) => fmtDuration(r.duration_min) }, { key: "operating_days", label: "Runs" }] },
  fares: { label: "Fares", path: "/fares", hint: "Fares are full-route amounts and exist only for some services.", sorts: [["service", "Service"], ["amount", "Amount"]],
    cols: [{ key: "service_no", label: "Service" }, { key: "service_type", label: "Type" }, { key: "source", label: "From" }, { key: "destination", label: "To" }, { key: "amount_inr", label: "Fare", render: (r) => fmtInr(r.amount_inr) }, { key: "scope", label: "Applies to" }] },
};

export default function Info() {
  const { language, t: translate } = useLanguage();
  const [sp, setSp] = useSearchParams();
  const tab = TABS[sp.get("tab") || ""] ? sp.get("tab")! : "routes";
  const tabInfo = TABS[tab];
  const [q, setQ] = useState("");
  const [sort, setSort] = useState("");
  const [type, setType] = useState("");
  const [page, setPage] = useState(1);
  const dq = useDebounced(q, 250);
  const meta = useAsync(() => api.get("/meta"), []);
  const types = useAsync(() => api.get("/service-types"), []);
  const res = useAsync(() => api.get(tabInfo.path, { q: dq, sort: sort || tabInfo.sorts[0][0], service_type: tabInfo.types ? type : undefined, page, page_size: 12 }), [tab, dq, sort, type, page]);
  const change = (id: string) => { setSp({ tab: id }); setQ(""); setSort(""); setType(""); setPage(1); };
  const d = meta.data;
  return (
    <>
      <PageHead title="Transportation Information Centre">Routes, stops, services, schedules and fares as stored in this installation.</PageHead>
      <div className="wrap stack" style={{ paddingBottom: 56 }}>
        <div className="card-flat stack" style={{ gap: 6 }}>
          <div className="row"><strong>{translate("Dataset")}:</strong> <span>{d?.dataset_name || "…"}</span></div>
          <div className="hint">{translate("Source")}: {d?.source || "…"} · {translate("Updated")}: {fmtStamp(d?.updated_at) || translate("unknown")}</div>
          {d?.is_demo && <Notice><p><strong>{translate("Demo records.")}</strong> {d.demo_notice} {translate("Replace them with verified data via Admin → Import.")}</p></Notice>}
        </div>
        <Tabs value={tab} onChange={change} tabs={Object.entries(TABS).map(([id, v]) => ({ id, label: v.label }))} />
        <div className="row">
          <div className="field" style={{ flex: "1 1 240px" }}><label htmlFor="iq">{translate("Search")} {translate(tabInfo.label).toLowerCase()}</label><input id="iq" className="input" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder={translate(tabInfo.hint)} /></div>
          <div className="field"><label htmlFor="is">{translate("Sort by")}</label><select id="is" className="input" value={sort || tabInfo.sorts[0][0]} onChange={(e) => setSort(e.target.value)}>{tabInfo.sorts.map(([v, l]) => <option key={v} value={v}>{translate(l)}</option>)}</select></div>
          {tabInfo.types && <div className="field"><label htmlFor="it">{translate("Service type")}</label><select id="it" className="input" value={type} onChange={(e) => { setType(e.target.value); setPage(1); }}><option value="">{translate("All")}</option>{types.data?.items.map((x: any) => <option key={x.name}>{translate(x.name)}</option>)}</select></div>}
        </div>
        {res.loading && <SkeletonList n={4} h={52} />}
        {res.error && <ErrorNotice message={res.error} />}
        {res.data && !res.loading && (res.data.items.length === 0 ? <EmptyState title={`${translate("No")} ${translate(tabInfo.label).toLowerCase()} ${translate("found")}`}>{translate("Nothing matches your search.")}</EmptyState> : (
          <div className="table-wrap"><table className="t stackable">
            <thead><tr>{tabInfo.cols.map((c) => <th key={c.key}>{translate(c.label)}</th>)}</tr></thead>
            <tbody>{res.data.items.map((r: any, i: number) => <tr key={r.id ?? i}>{tabInfo.cols.map((c) => {
              const value = c.render ? c.render(r) : r[c.key] ?? "—";
              return <td key={c.key} data-label={translate(c.label)} className="tnum">{typeof value === "string" ? localizePlace(translate(value), language) : value}</td>;
            })}</tr>)}</tbody>
          </table></div>))}
        {res.data && <Pager page={page} pageSize={12} total={res.data.total} onPage={setPage} />}
        <DemoNotice meta={d} />
      </div>
    </>
  );
}
