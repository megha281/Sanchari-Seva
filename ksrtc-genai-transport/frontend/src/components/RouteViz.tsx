import { fmtDuration } from "../services/format";
import { localizePlace, useLanguage } from "../hooks/useLanguage";

type RS = { name: string; latitude?: number | null; longitude?: number | null; distance_from_start_km?: number | null; offset_minutes?: number | null; km?: number | null; offset_min?: number | null };

export function Timeline({ stops, from, to }: { stops: RS[]; from?: string; to?: string }) {
  const { language, t } = useLanguage();
  const i0 = from ? stops.findIndex((s) => s.name === from) : -1;
  const i1 = to ? stops.findIndex((s) => s.name === to) : -1;
  return (
    <ol className="tl" aria-label={t("Ordered stops")}>
      {stops.map((s, i) => {
        const km = s.distance_from_start_km ?? s.km, off = s.offset_minutes ?? s.offset_min;
        const outside = i0 >= 0 && i1 >= 0 && (i < i0 || i > i1);
        return (
          <li key={s.name + i} className={`${i === 0 || i === stops.length - 1 ? "end" : ""} ${outside ? "dim" : ""}`}>
            <div className="tl-row">
              <strong>{localizePlace(s.name, language)}</strong>
              <span className="meta tnum">{off !== null && off !== undefined ? `+${fmtDuration(off)}` : ""}{km !== null && km !== undefined ? ` · ${km} km` : ""}</span>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** Schematic plot of real stop coordinates (equirectangular). Not a street map, and no live positions. */
export function RouteMap({ stops }: { stops: RS[] }) {
  const { language } = useLanguage();
  const pts = stops.filter((s) => s.latitude != null && s.longitude != null);
  if (pts.length < 2) return <p className="hint">Map unavailable: stop coordinates are not recorded for this route.</p>;
  const W = 560, H = 380, P = 56;
  const lats = pts.map((p) => p.latitude as number), lngs = pts.map((p) => p.longitude as number);
  const minLat = Math.min(...lats), maxLat = Math.max(...lats), minLng = Math.min(...lngs), maxLng = Math.max(...lngs);
  const k = Math.cos(((minLat + maxLat) / 2) * Math.PI / 180);
  const spanX = Math.max((maxLng - minLng) * k, 1e-6), spanY = Math.max(maxLat - minLat, 1e-6);
  const scale = Math.min((W - 2 * P) / spanX, (H - 2 * P) / spanY);
  const ox = (W - spanX * scale) / 2, oy = (H - spanY * scale) / 2;
  const xy = (p: RS) => [ox + ((p.longitude as number) - minLng) * k * scale, oy + (maxLat - (p.latitude as number)) * scale];
  const path = pts.map((p) => xy(p).join(",")).join(" ");
  return (
    <figure className="map-box" style={{ margin: 0 }}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Schematic route plot through ${pts.length} stops`}>
        <polyline points={path} fill="none" stroke="#c7f36b" strokeWidth="3" strokeDasharray="2 7" strokeLinecap="round" />
        {pts.map((p, i) => {
          const [x, y] = xy(p);
          const end = i === 0 || i === pts.length - 1;
          const right = x < W / 2;
          return (
            <g key={p.name}>
              <circle cx={x} cy={y} r={end ? 8 : 5} fill={end ? "#c7f36b" : "#101820"} stroke="#c7f36b" strokeWidth="2.5" />
              <text x={x + (right ? 12 : -12)} y={y + 4} textAnchor={right ? "start" : "end"} fill={end ? "#f7f5ef" : "#bbd7f0"} fontSize={end ? 14 : 11} fontWeight={end ? 700 : 400}>{localizePlace(p.name, language)}</text>
            </g>
          );
        })}
      </svg>
      <figcaption className="map-cap">Schematic plot from approximate stop coordinates. Not a street map; no live bus positions are available.</figcaption>
    </figure>
  );
}
