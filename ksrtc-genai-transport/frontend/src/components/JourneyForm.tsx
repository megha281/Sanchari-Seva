import { FormEvent, useEffect, useState } from "react";
import { ArrowLeftRight, Search } from "lucide-react";
import StopInput from "./StopInput";
import { PERIODS, todayIso } from "../services/format";
import { useLanguage } from "../hooks/useLanguage";

export type JourneyValues = { source: string; destination: string; date: string; period: string; route: string };

export default function JourneyForm({ initial, onSubmit, submitLabel = "Search buses", busy, showRoute = false }:
  { initial?: Partial<JourneyValues>; onSubmit: (v: JourneyValues) => void; submitLabel?: string; busy?: boolean; showRoute?: boolean }) {
  const { t } = useLanguage();
  const [v, setV] = useState<JourneyValues>({ source: "", destination: "", date: "", period: "", route: "", ...initial });
  const [errors, setErrors] = useState<{ source?: string; destination?: string; date?: string }>({});
  useEffect(() => { if (initial) setV((x) => ({ ...x, ...initial })); }, [initial?.source, initial?.destination, initial?.date, initial?.period, initial?.route]); // eslint-disable-line

  const swap = () => setV((x) => ({ ...x, source: x.destination, destination: x.source }));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const err: typeof errors = {};
    if (!v.source.trim()) err.source = t("Enter where you are starting from.");
    if (!v.destination.trim()) err.destination = t("Enter where you are going.");
    if (v.source.trim() && v.source.trim().toLowerCase() === v.destination.trim().toLowerCase()) err.destination = t("Choose a different destination.");
    if (v.date && v.date < todayIso()) err.date = t("Choose today or a later date.");
    setErrors(err);
    if (!Object.keys(err).length) onSubmit({ ...v, source: v.source.trim(), destination: v.destination.trim(), route: v.route.trim() });
  };

  return (
    <form className="jform" onSubmit={submit} noValidate aria-label={t("Journey search")}>
      <div className="jform-grid">
        <StopInput label={t("From")} value={v.source} onChange={(s) => setV({ ...v, source: s })} error={errors.source} placeholder={t("e.g. Bengaluru")} />
        <button type="button" className="btn btn-ghost btn-icon swap" onClick={swap} aria-label={t("Swap source and destination")}><ArrowLeftRight size={18} /></button>
        <StopInput label={t("To")} value={v.destination} onChange={(s) => setV({ ...v, destination: s })} error={errors.destination} placeholder={t("e.g. Mysuru")} />
      </div>
      <div className="jform-row">
        <div className="field">
          <label htmlFor="jf-date">{t("Travel date")}</label>
          <input id="jf-date" type="date" className="input" min={todayIso()} value={v.date} onChange={(e) => setV({ ...v, date: e.target.value })} aria-invalid={!!errors.date} />
          {errors.date && <span className="field-error">{errors.date}</span>}
        </div>
        {showRoute ? (
          <div className="field">
            <label htmlFor="jf-route">{t("Route")}</label>
            <input id="jf-route" className="input" value={v.route} onChange={(e) => setV({ ...v, route: e.target.value })} placeholder={t("Enter route name or code")} />
          </div>
        ) : (
          <div className="field">
            <label htmlFor="jf-period">{t("Preferred departure")}</label>
            <select id="jf-period" className="input" value={v.period} onChange={(e) => setV({ ...v, period: e.target.value })}>
              {PERIODS.map((p) => <option key={p.value} value={p.value}>{t(p.label)}</option>)}
            </select>
          </div>
        )}
        <button className="btn btn-dark" type="submit" disabled={busy}><Search size={18} /> {t(submitLabel)}</button>
      </div>
    </form>
  );
}
