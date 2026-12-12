import { Link } from "react-router-dom";
import { Bookmark, BookmarkCheck, ArrowRightLeft, Route as RouteIcon, GitCompare } from "lucide-react";
import { useState } from "react";
import { fmtDuration, fmtInr } from "../services/format";
import { useTravelData } from "../hooks/useTravelData";
import { useToast } from "../hooks/useToast";
import { localizePlace, useLanguage } from "../hooks/useLanguage";

export function LegRow({ leg, selected, onCompare, compact }: { leg: any; selected?: boolean; onCompare?: (leg: any) => void; compact?: boolean }) {
  const td = useTravelData();
  const toast = useToast();
  const { language, t } = useLanguage();
  const [open, setOpen] = useState(false);
  const saved = td.isSaved(leg.source, leg.destination, leg.service_no);
  const save = async () => {
    try { toast.success((await td.toggleSaved(leg.source, leg.destination, leg.service_no, leg.service_name)) ? t("Saved to your routes.") : t("Removed from saved routes.")); }
    catch (e: any) { toast.error(e.message); }
  };
  const fare = fmtInr(leg.fare_inr);
  return (
    <article className={`result ${selected ? "selected" : ""}`} aria-label={`${leg.service_no} ${localizePlace(leg.source, language)} to ${localizePlace(leg.destination, language)}`}>
      <div className="result-top">
        <div className="row" style={{ gap: 8 }}>
          <strong>{leg.service_no}</strong><span className="badge badge-lime">{leg.service_type}</span>
        </div>
        <span className="hint">{t("Runs")} {leg.operating_days}</span>
      </div>
      <div className="times">
        <div><span className="t tnum">{leg.departure}</span><small>{localizePlace(leg.source, language)}</small></div>
        <div className="mid"><i /><span className="tnum">{fmtDuration(leg.duration_min)}{leg.distance_km ? ` · ${Math.round(leg.distance_km)} km` : ""}</span></div>
        <div style={{ textAlign: "right" }}><span className="t tnum">{leg.arrival}</span>{leg.arrives_next_day && <sup title={t("Arrives the next day")}> +1</sup>}<small>{localizePlace(leg.destination, language)}</small></div>
      </div>
      {!compact && (
        <div className="stops-inline">
          {leg.intermediate_stops.length ? (
            <>
              <button className="link-btn" onClick={() => setOpen(!open)} aria-expanded={open}>{leg.intermediate_stops.length} {t("intermediate stops")}</button>
              {open ? `: ${leg.intermediate_stops.map((stop: string) => localizePlace(stop, language)).join(" → ")}` : ""}
            </>
          ) : "No intermediate stops recorded."}
        </div>
      )}
      <div className="row between">
        <div>{fare ? <><span className="fare tnum">{fare}</span> <span className="hint">full-route fare</span></> : <span className="hint">{leg.fare_note || "Fare not available in dataset"}</span>}</div>
        <div className="result-actions">
          <Link className="btn btn-ghost btn-sm" to={`/routes/${leg.route_id}`}><RouteIcon size={16} /> {t("Route details")}</Link>
          {onCompare && <button className="btn btn-ghost btn-sm" onClick={() => onCompare(leg)} aria-pressed={!!selected}><GitCompare size={16} /> {selected ? t("Selected") : t("Compare")}</button>}
          <button className="btn btn-ghost btn-sm" onClick={save} aria-pressed={!!saved}>{saved ? <BookmarkCheck size={16} /> : <Bookmark size={16} />} {saved ? t("Saved") : t("Save")}</button>
        </div>
      </div>
    </article>
  );
}

export function JourneyCard({ journey, compact }: { journey: any; compact?: boolean }) {
  const { language, t } = useLanguage();
  return (
    <div className="stack" style={{ gap: 8 }}>
      {journey.kind === "transfer" && (
        <div className="row"><span className="badge badge-ai"><ArrowRightLeft size={14} /> {journey.transfers} {t("transfer")}</span>
          <span className="hint tnum">{journey.departure} → {journey.arrival}{journey.arrives_next_day ? " (+1)" : ""} · total {fmtDuration(journey.duration_min)}{journey.total_fare_inr ? ` · ${fmtInr(journey.total_fare_inr)}` : ""}</span></div>
      )}
      {journey.legs.map((leg: any, i: number) => (
        <div key={leg.service_no + leg.departure} className="stack" style={{ gap: 8 }}>
          <LegRow leg={leg} compact={compact} />
          {journey.transfer_points[i] && (
            <div className="leg-sep"><ArrowRightLeft size={16} /> {t("Change at")} <strong>{localizePlace(journey.transfer_points[i].stop, language)}</strong>; {t("listed wait")} {fmtDuration(journey.transfer_points[i].wait_min)}. {t("Connection is not guaranteed.")}</div>
          )}
        </div>
      ))}
    </div>
  );
}
