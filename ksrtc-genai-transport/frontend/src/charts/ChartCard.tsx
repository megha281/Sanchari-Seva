import { ReactNode, useRef } from "react";
import { Download, Image } from "lucide-react";
import { csvOf } from "../services/format";
import { downloadText } from "../services/api";
import { useLanguage } from "../hooks/useLanguage";

export const PALETTE = ["#c7f36b", "#bbd7f0", "#7fb2e0", "#e8d68c", "#9ad0c2", "#d9a5b3"];
export const AXIS = { stroke: "#7a8490", fontSize: 12, tickLine: false } as const;
export const GRID = "#2d3d4d";
export const TIP = { contentStyle: { background: "#101820", border: "1px solid #3a4d60", borderRadius: 10, color: "#f7f5ef" }, itemStyle: { color: "#f7f5ef" }, labelStyle: { color: "#c7f36b" }, cursor: { fill: "rgba(199,243,107,.08)" } };

function exportPng(box: HTMLDivElement | null, name: string) {
  const svg = box?.querySelector("svg.recharts-surface") as SVGSVGElement | null;
  if (!svg) return;
  const { width, height } = svg.getBoundingClientRect();
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.setAttribute("width", String(width));
  clone.setAttribute("height", String(height));
  const img = new window.Image();
  img.onload = () => {
    const c = document.createElement("canvas");
    c.width = width * 2; c.height = height * 2;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#1a2632"; ctx.fillRect(0, 0, c.width, c.height);
    ctx.scale(2, 2); ctx.drawImage(img, 0, 0);
    const a = document.createElement("a");
    a.href = c.toDataURL("image/png"); a.download = `${name}.png`; a.click();
  };
  img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(clone));
}

export default function ChartCard({ title, subtitle, source, rows, name, children, empty }:
  { title: string; subtitle?: string; source?: string; rows: Record<string, any>[]; name: string; children: ReactNode; empty?: boolean }) {
  const { t } = useLanguage();
  const box = useRef<HTMLDivElement>(null);
  const isEmpty = empty ?? rows.length === 0;
  return (
    <section className="card chart-card" aria-label={t(title)}>
      <header>
        <div><h3>{t(title)}</h3>{subtitle && <p className="hint" style={{ margin: 0 }}>{t(subtitle)}</p>}</div>
        <div className="row" style={{ gap: 6 }}>
          <button className="btn btn-ghost btn-sm" disabled={isEmpty} onClick={() => downloadText(`${name}.csv`, csvOf(rows))} aria-label={t(`Download ${title} as CSV`)}><Download size={14} /> CSV</button>
          <button className="btn btn-ghost btn-sm" disabled={isEmpty} onClick={() => exportPng(box.current, name)} aria-label={t(`Download ${title} as image`)}><Image size={14} /> PNG</button>
        </div>
      </header>
      <div className="chart-box" ref={box}>
        {isEmpty ? <div className="empty" style={{ background: "transparent", borderColor: "var(--line-dark)", padding: 28 }}><p style={{ margin: 0 }}>{t("No data for the current filters.")}</p></div> : children}
      </div>
      {source && <span className="src-tag">{source}</span>}
    </section>
  );
}
