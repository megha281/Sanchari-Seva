export function fmtDuration(min?: number | null) {
  if (min === undefined || min === null) return "—";
  const h = Math.floor(min / 60), m = Math.round(min % 60);
  return h ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m`;
}
export const fmtInr = (n?: number | null) => (n === null || n === undefined ? null : `₹${Math.round(n).toLocaleString("en-IN")}`);
export function fmtStamp(s?: string | null) {
  if (!s) return null;
  const d = new Date(/Z$|[+-]\d\d:\d\d$/.test(s) ? s : s + "Z");
  return isNaN(d.getTime()) ? s : d.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
}
export const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
export const PERIODS: { value: string; label: string }[] = [
  { value: "", label: "Any time" }, { value: "morning", label: "Morning (5am–12pm)" }, { value: "afternoon", label: "Afternoon (12–5pm)" },
  { value: "evening", label: "Evening (5–9pm)" }, { value: "night", label: "Night (9pm–5am)" },
];
export function csvOf(rows: Record<string, any>[]) {
  if (!rows.length) return "";
  const cols = Object.keys(rows[0]);
  const esc = (v: any) => { const s = v === null || v === undefined ? "" : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return [cols.join(","), ...rows.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\n") + "\n";
}
