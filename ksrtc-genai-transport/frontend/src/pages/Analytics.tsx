import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Download, FilterX } from "lucide-react";
import ChartCard, { AXIS, GRID, PALETTE, TIP } from "../charts/ChartCard";
import { api } from "../services/api";
import { useAsync } from "../hooks/useAsync";
import { ErrorNotice, Notice, Pager, Skeleton, Tabs } from "../components/ui";
import { fmtStamp } from "../services/format";
import { localizePlace, useLanguage } from "../hooks/useLanguage";

function Bars({ data, x, y, color = PALETTE[0], horizontal }: { data: any[]; x: string; y: string; color?: string; horizontal?: boolean }) {
  const { language, t } = useLanguage();
  const chartData = data.map((row) => ({ ...row, [x]: localizePlace(t(String(row[x])), language) }));
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={chartData} layout={horizontal ? "vertical" : "horizontal"} margin={{ left: horizontal ? 24 : 0, right: 12, top: 8 }}>
        <CartesianGrid stroke={GRID} strokeDasharray="3 4" vertical={!horizontal} horizontal={!!horizontal ? false : true} />
        {horizontal ? <><XAxis type="number" {...AXIS} allowDecimals={false} /><YAxis type="category" dataKey={x} width={96} {...AXIS} /></> :
          <><XAxis dataKey={x} {...AXIS} interval={0} tick={{ fontSize: 11, fill: "#aebac6" }} /><YAxis {...AXIS} allowDecimals={false} /></>}
        <Tooltip {...TIP} />
        <Bar dataKey={y} fill={color} radius={horizontal ? [0, 6, 6, 0] : [6, 6, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

function SortTable({ rows, cols, name }: { rows: any[]; cols: [string, string][]; name: string }) {
  const { language, t } = useLanguage();
  const [key, setKey] = useState(cols[cols.length - 1][0]);
  const [dir, setDir] = useState<1 | -1>(-1);
  const [page, setPage] = useState(1);
  const sorted = useMemo(() => [...rows].sort((a, b) => (a[key] > b[key] ? 1 : a[key] < b[key] ? -1 : 0) * dir), [rows, key, dir]);
  const size = 8;
  return (
    <div>
      <div className="table-wrap"><table className="t stackable">
        <thead><tr>{cols.map(([k, l]) => <th key={k} aria-sort={key === k ? (dir === 1 ? "ascending" : "descending") : "none"}>
          <button onClick={() => { if (key === k) setDir((dir * -1) as 1 | -1); else { setKey(k); setDir(-1); } setPage(1); }}>{t(l)}{key === k ? (dir === 1 ? " ▲" : " ▼") : ""}</button></th>)}</tr></thead>
        <tbody>{sorted.slice((page - 1) * size, page * size).map((r, i) => <tr key={i}>{cols.map(([k, l]) => <td key={k} data-label={t(l)} className="tnum">{typeof r[k] === "string" ? localizePlace(t(r[k]), language) : r[k] ?? "—"}</td>)}</tr>)}</tbody>
      </table></div>
      <Pager page={page} pageSize={size} total={rows.length} onPage={setPage} />
    </div>
  );
}

export default function Analytics() {
  const { language, t } = useLanguage();
  const [f, setF] = useState({ service_type: "", source: "", destination: "", period: "" });
  const [tab, setTab] = useState("overview");
  const types = useAsync(() => api.get("/service-types"), []);
  const stops = useAsync(() => api.get("/stops", { page_size: 200 }), []);
  const ov = useAsync(() => api.get("/analytics/overview", f), [JSON.stringify(f)]);
  const rt = useAsync(() => api.get("/analytics/routes", f), [JSON.stringify(f)]);
  const sc = useAsync(() => api.get("/analytics/schedules", f), [JSON.stringify(f)]);
  const hi = useAsync(() => api.get("/analytics/history"), []);
  const err = ov.error || rt.error || sc.error;
  const src = ov.data?.data_source;
  const tag = src ? `Source: ${src.dataset}${src.is_demo ? " (demo data)" : ""} · updated ${fmtStamp(src.updated_at) || "time unknown"}` : undefined;
  const set = (k: string, v: string) => setF({ ...f, [k]: v });
  const filtered = Object.values(f).some(Boolean);
  const k = ov.data?.kpis;
  const names = stops.data?.items.map((s: any) => s.name) || [];

  return (
    <div className="wrap" style={{ paddingBottom: 72 }}>
      <div className="page-head" style={{ paddingBottom: 8 }}>
        <h1>{t("Transportation Analytics Studio")}</h1>
        <p className="muted">Every figure is calculated from records in the database. Counts describe scheduled supply, not passenger demand.</p>
      </div>
      <div className="card" style={{ marginBottom: 20 }}>
        <div className="jform-row" style={{ marginTop: 0 }}>
          {([["source", "Source", names], ["destination", "Destination", names]] as const).map(([key, label, opts]) => (
            <div className="field" key={key}><label htmlFor={`a-${key}`}>{label}</label>
              <select id={`a-${key}`} className="input" value={(f as any)[key]} onChange={(e) => set(key, e.target.value)}><option value="">{t("All")}</option>{opts.map((n: string) => <option key={n} value={n}>{localizePlace(n, language)}</option>)}</select></div>))}
          <div className="field"><label htmlFor="a-type">{t("Service type")}</label>
            <select id="a-type" className="input" value={f.service_type} onChange={(e) => set("service_type", e.target.value)}><option value="">{t("All")}</option>{types.data?.items.map((x: any) => <option key={x.name}>{t(x.name)}</option>)}</select></div>
          <div className="field"><label htmlFor="a-period">{t("Departure period")}</label>
            <select id="a-period" className="input" value={f.period} onChange={(e) => set("period", e.target.value)}><option value="">{t("All")}</option>{["morning", "afternoon", "evening", "night"].map((p) => <option key={p}>{t(p)}</option>)}</select></div>
          <button className="btn btn-ghost" disabled={!filtered} onClick={() => setF({ service_type: "", source: "", destination: "", period: "" })}><FilterX size={16} /> {t("Reset")}</button>
        </div>
      </div>
      {err && <ErrorNotice message={err} />}
      {src?.is_demo && <div style={{ marginBottom: 16 }}><Notice><p>These analytics describe <strong>illustrative demo records</strong>, not verified KSRTC operations.</p></Notice></div>}
      <div className="grid grid-4" style={{ marginBottom: 24 }}>
        {k ? ([["Routes", k.total_routes], ["Services", k.total_services], ["Stops", k.total_stops], ["Timetable rows", k.total_schedules], ["Service types", k.service_types]] as const).map(([l, v]) => (
          <div className="card" key={l}><div className="kpi"><b className="tnum">{v}</b><span>{l}</span></div></div>)) : [0, 1, 2, 3].map((i) => <Skeleton key={i} h={90} r={20} />)}
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "overview", label: "Routes" }, { id: "schedules", label: "Schedules" }, { id: "history", label: "History" }]} />

      {tab === "overview" && rt.data && (
        <div className="stack">
          <div className="grid grid-2">
            <ChartCard title="Routes by destination" source={tag} rows={rt.data.by_destination} name="routes_by_destination"><Bars data={rt.data.by_destination} x="name" y="count" horizontal /></ChartCard>
            <ChartCard title="Routes by source" source={tag} rows={rt.data.by_source} name="routes_by_source"><Bars data={rt.data.by_source} x="name" y="count" color={PALETTE[1]} horizontal /></ChartCard>
            <ChartCard title="Route-distance distribution" subtitle={rt.data.routes_without_distance ? `${rt.data.routes_without_distance} routes have no recorded distance` : undefined} source={tag} rows={rt.data.distance_distribution} name="distance_distribution" empty={!rt.data.distance_distribution.some((d: any) => d.count)}><Bars data={rt.data.distance_distribution} x="bucket" y="count" /></ChartCard>
            <ChartCard title="Most represented routes" subtitle={rt.data.metric_note} source={tag} rows={rt.data.most_represented} name="most_represented_routes"><Bars data={rt.data.most_represented} x="route" y="schedules" color={PALETTE[2]} horizontal /></ChartCard>
          </div>
          <div className="card"><div className="row between" style={{ marginBottom: 12 }}><h3 style={{ margin: 0 }}>Route table</h3>
            <button className="btn btn-ghost btn-sm" onClick={() => api.download("/analytics/export/route_table", "route_table.csv", f)}><Download size={14} /> Download CSV</button></div>
            {rt.data.table.length ? <SortTable rows={rt.data.table} name="route_table" cols={[["route", "Route"], ["source", "From"], ["destination", "To"], ["distance_km", "km"], ["stops", "Stops"], ["services", "Services"], ["schedules", "Timetable rows"]]} /> : <p className="muted">No routes match the filters.</p>}</div>
        </div>)}

      {tab === "schedules" && sc.data && (
        <div className="stack">
          <div className="grid grid-2">
            <ChartCard title="Departures by period" subtitle="Timetable rows by departure time of day" source={tag} rows={sc.data.by_period} name="departures_by_period" empty={!sc.data.by_period.some((d: any) => d.count)}><Bars data={sc.data.by_period} x="period" y="count" /></ChartCard>
            <ChartCard title="Departures by hour" source={tag} rows={sc.data.by_hour} name="departures_by_hour" empty={!sc.data.by_hour.some((d: any) => d.count)}><Bars data={sc.data.by_hour} x="hour" y="count" color={PALETTE[1]} /></ChartCard>
            <ChartCard title="Journey-duration distribution" source={tag} rows={sc.data.duration_distribution} name="duration_distribution" empty={!sc.data.duration_distribution.some((d: any) => d.count)}><Bars data={sc.data.duration_distribution} x="bucket" y="count" color={PALETTE[3]} /></ChartCard>
            <ChartCard title="Service-type distribution" subtitle="Number of services" source={tag} rows={sc.data.service_types} name="service_types">
              <ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={sc.data.service_types} dataKey="services" nameKey="service_type" innerRadius={55} outerRadius={95} paddingAngle={2} stroke="#1a2632">
                {sc.data.service_types.map((_: any, i: number) => <Cell key={i} fill={PALETTE[i % PALETTE.length]} />)}</Pie><Tooltip {...TIP} /><Legend wrapperStyle={{ color: "#cfd8e0", fontSize: 12 }} /></PieChart></ResponsiveContainer></ChartCard>
          </div>
          <div className="grid grid-2">
            <ChartCard title="Service frequency by route" subtitle="Timetable rows per route" source={tag} rows={sc.data.frequency_by_route} name="frequency_by_route"><Bars data={sc.data.frequency_by_route.slice(0, 12)} x="route" y="schedules" horizontal /></ChartCard>
            <div className="card"><h3>Schedule coverage</h3>
              {([["Routes with at least one timetable row", sc.data.coverage.routes_with_schedules, sc.data.coverage.routes_total, sc.data.coverage.routes_pct], ["Services with at least one timetable row", sc.data.coverage.services_with_schedules, sc.data.coverage.services_total, sc.data.coverage.services_pct]] as const).map(([l, a, b, pct]) => (
                <div key={l} style={{ marginBottom: 16 }}><div className="row between"><span>{l}</span><strong className="tnum">{a}/{b} · {pct}%</strong></div><div className="score-bar" style={{ background: "var(--midnight-3)" }}><i style={{ width: `${pct}%` }} /></div></div>))}
              <p className="hint">Hours of the day with at least one departure: {sc.data.coverage.hours_with_departures} of 24.</p>
              <h3 style={{ marginTop: 20 }}>Duration by service type</h3>
              <SortTable rows={sc.data.duration_by_type} name="duration_by_type" cols={[["service_type", "Type"], ["min_min", "Min (min)"], ["avg_min", "Avg (min)"], ["max_min", "Max (min)"]]} /></div>
          </div>
        </div>)}

      {tab === "history" && hi.data && (
        <div className="stack">
          <Notice kind="info"><p>{hi.data.message}</p></Notice>
          <ChartCard title="Dataset edits over time" subtitle="Records written by committed imports per day (not operations or demand)" rows={hi.data.dataset_change_timeline} name="dataset_changes" source={tag}><Bars data={hi.data.dataset_change_timeline} x="date" y="records_changed" /></ChartCard>
          <div className="card"><h3>Not available</h3><ul className="muted"><li>Historical service frequency and travel-time trends: no historical operating records imported.</li><li>Passenger demand: no demand records imported. Number of services is not demand.</li></ul></div>
        </div>)}
    </div>
  );
}
