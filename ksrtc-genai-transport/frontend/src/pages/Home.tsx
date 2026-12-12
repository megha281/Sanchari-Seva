import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, LocateFixed, Sparkles, MapPin } from "lucide-react";
import JourneyForm from "../components/JourneyForm";
import { DemoNotice, Skeleton } from "../components/ui";
import { useAsync } from "../hooks/useAsync";
import { api } from "../services/api";
import { fmtDuration } from "../services/format";
import { useTravelData } from "../hooks/useTravelData";
import { localizePlace, useLanguage } from "../hooks/useLanguage";

export default function Home() {
  const { language, t } = useLanguage();
  const nav = useNavigate();
  const td = useTravelData();
  const meta = useAsync(() => api.get("/meta"), []);
  const featured = meta.data?.featured_routes?.[0];
  const detail = useAsync(() => (featured ? api.get(`/routes/${featured.id}`) : Promise.resolve(null)), [featured?.id]);
  const go = (v: any) => {
    td.addRecent({ source: v.source, destination: v.destination, travel_date: v.date || null, period: v.period || null });
    nav(`/search?${new URLSearchParams({ source: v.source, destination: v.destination, ...(v.date && { date: v.date }), ...(v.period && { period: v.period }) })}`);
  };
  return (
    <>
      <section className="hero on-dark dark">
        <div className="wrap hero-grid">
          <div>
            <span className="badge badge-ai" style={{ marginBottom: 20 }}><Sparkles size={14} /> Grounded AI travel assistant</span>
            <h1>{t("Your next journey starts with a conversation.")}</h1>
            <p className="lead">{t("Explore KSRTC transportation information, compare available routes, and plan your journey with an intelligent travel assistant.")}</p>
            <div className="hero-actions">
              <Link to="/assistant" className="btn btn-primary"><Sparkles size={18} /> {t("Ask the assistant")}</Link>
              <Link to="/routes" className="btn btn-ghost">{t("Explore routes")} <ArrowRight size={18} /></Link>
            </div>
          </div>
          <aside className="ticket" aria-label={t("Featured route from the dataset")}>
            {detail.loading || !detail.data ? <Skeleton h={260} r={16} /> : (
              <>
                <div className="ticket-head">
                  <strong>{localizePlace(detail.data.source, language)} → {localizePlace(detail.data.destination, language)}</strong>
                </div>
                <ul className="ticket-stops">
                  {detail.data.stops.map((s: any) => <li key={s.stop_id}><span>{localizePlace(s.name, language)}</span><span className="tnum">{s.offset_minutes != null ? `+${fmtDuration(s.offset_minutes)}` : ""}</span></li>)}
                </ul>
                <p className="hint" style={{ color: "#aebac6", marginTop: 14, marginBottom: 0 }}>{t("Stop order and recorded offsets from the dataset.")}</p>
              </>
            )}
          </aside>
        </div>
      </section>

      <div className="wrap hero-search"><JourneyForm onSubmit={go} /></div>

      <section className="section wrap tracking-promo-section" aria-labelledby="tracking-promo-title">
        <div className="tracking-promo">
          <div className="tracking-promo-icon" aria-hidden="true"><LocateFixed size={28} /></div>
          <div className="tracking-promo-copy">
            <span className="badge badge-lime">{t("Passenger-based estimate")}</span>
            <h2 id="tracking-promo-title">{t("Track your journey to the next stop")}</h2>
            <p>{t("If you are travelling on a bus, share your device location with consent to see an approximate next-stop prediction. This is not official KSRTC vehicle tracking.")}</p>
          </div>
          <Link to="/tracking" className="btn btn-primary">{t("Open bus tracking")} <ArrowRight size={18} /></Link>
        </div>
      </section>

      <section className="wrap" style={{ paddingTop: 20 }}><DemoNotice meta={meta.data} /></section>

      <section className="section wrap">
        <h2>{t("Popular destinations in this dataset")}</h2>
        <p className="muted">{t("Ranked by the number of timetable rows recorded for routes ending there. This is a supply count, not passenger demand.")}</p>
        {meta.loading ? <div className="grid grid-3">{[0, 1, 2].map((i) => <Skeleton key={i} h={110} r={20} />)}</div> : (
          <div className="grid grid-3">
            {meta.data?.popular_destinations.map((d: any) => (
              <Link key={d.name} className="dest-tile" to={`/search?destination=${encodeURIComponent(d.name)}`}>
                <MapPin size={18} /><h3>{localizePlace(d.name, language)}</h3><span className="muted tnum">{d.schedules} {t("listed departures")} · {d.routes} {t(d.routes === 1 ? "route" : "routes")}</span>
              </Link>
            ))}
          </div>
        )}
      </section>

      <section className="section wrap" style={{ paddingTop: 0 }}>
        <div className="row between"><h2>{t("Featured routes")}</h2><Link to="/routes" className="link-btn">{t("All routes")}</Link></div>
        <div className="grid grid-4">
          {meta.data?.featured_routes.map((r: any) => (
            <Link key={r.id} className="route-tile" to={`/routes/${r.id}`}>
              <span className="badge">{r.code}</span>
              <div className="rt-line"><b /><i /><b /></div>
              <h3 style={{ margin: 0 }}>{localizePlace(r.source, language)} to {localizePlace(r.destination, language)}</h3>
              <span className="muted tnum">{r.distance_km ? `${Math.round(r.distance_km)} km · ` : ""}{r.services} {t("services")}</span>
            </Link>
          ))}
        </div>
      </section>

      <section className="section" style={{ background: "var(--ivory-2)" }}>
        <div className="wrap">
          <h2>{t("How it works")}</h2>
          <ol className="steps">
            <li><h3>{t("Ask or search")}</h3><p className="muted">{t("Type a question, or choose a source, destination, date and preferred time.")}</p></li>
            <li><h3>{t("Check the records")}</h3><p className="muted">{t("Every answer is built from stored routes, stops and timetable rows. If something is not in the dataset, we say so.")}</p></li>
            <li><h3>{t("Compare and plan")}</h3><p className="muted">{t("Compare durations, stops and fares where recorded, and save the journeys you want to revisit.")}</p></li>
          </ol>
        </div>
      </section>


    </>
  );
}
