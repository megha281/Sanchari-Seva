import { FormEvent, useEffect, useRef, useState } from "react";
import { Send, Sparkles, Database, AlertCircle, RotateCcw } from "lucide-react";
import { api } from "../services/api";
import { useAsync } from "../hooks/useAsync";
import { JourneyCard } from "../components/Journey";
import { Timeline } from "../components/RouteViz";
import { PageHead } from "../components/ui";
import { useLanguage } from "../hooks/useLanguage";

type Msg = { role: "me" | "bot"; text: string; data?: any; error?: boolean };
const newSession = () => "s" + Math.random().toString(36).slice(2) + Date.now().toString(36);

export default function Assistant() {
  const { t } = useLanguage();
  const [session, setSession] = useState(() => sessionStorage.getItem("ksrtc_session") || newSession());
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const sugg = useAsync(() => api.get("/ai/suggestions"), []);
  const meta = useAsync(() => api.get("/meta"), []);
  useEffect(() => { sessionStorage.setItem("ksrtc_session", session); }, [session]);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [msgs, busy]);

  const send = async (q: string) => {
    const message = q.trim();
    if (!message || busy) return;
    setMsgs((m) => [...m, { role: "me", text: message }]);
    setText("");
    setBusy(true);
    try {
      const r = await api.post("/ai/chat", { message, session_id: session });
      setMsgs((m) => [...m, { role: "bot", text: r.reply, data: r }]);
    } catch (e: any) {
      setMsgs((m) => [...m, { role: "bot", text: e.message || t("Something went wrong."), error: true }]);
    } finally { setBusy(false); }
  };
  const submit = (e: FormEvent) => { e.preventDefault(); send(text); };
  const last = [...msgs].reverse().find((m) => m.data)?.data;
  const chips: string[] = last?.suggestions?.length ? last.suggestions : sugg.data?.items || [];
  const gem = meta.data?.gemini?.configured;

  return (
    <>
      <PageHead title="AI Travel Assistant">{t("Ask about services in natural language. Answers are grounded in the stored dataset: if something is not recorded, the assistant says so.")}</PageHead>
      <div className="wrap" style={{ paddingBottom: 56 }}>
        <div className="row between" style={{ marginBottom: 12 }}>
          {gem && <span className="badge badge-ai"><Sparkles size={14} /> {t("Gemini enabled")}</span>}
          <button className="btn btn-ghost btn-sm" onClick={() => { setMsgs([]); setSession(newSession()); }}><RotateCcw size={14} /> {t("New conversation")}</button>
        </div>
        <div className="chat">
          <div className="chat-log" aria-live="polite">
            {msgs.length === 0 && (
              <div className="msg bot"><div className="bubble"><p>{t("Hello! I can look up bus services between two places in the dataset, list stops on a route, compare options and suggest alternatives. I can’t book tickets or show live bus positions. Where would you like to go?")}</p></div></div>
            )}
            {msgs.map((m, i) => (
              <div key={i} className={`msg ${m.role}`}>
                <div className="bubble" style={m.error ? { background: "var(--danger-wash)" } : undefined}>
                  {m.error && <AlertCircle size={16} style={{ verticalAlign: "-3px" }} />} <p style={{ display: "inline" }}>{m.text}</p>
                </div>
                {m.data && (
                  <>
                    <div className="row">
                      {m.data.mode === "gemini" ? <span className="badge badge-ai"><Sparkles size={13} /> {t("Gemini, grounded in dataset records")}</span>
                        : m.data.notice ? <span className="badge"><Database size={13} /> {t("From database records")}</span> : null}
                      {m.data.context?.source && m.data.context?.destination && <span className="hint">{m.data.context.source} → {m.data.context.destination}{m.data.context.period ? ` · ${m.data.context.period}` : ""}{m.data.context.date ? ` · ${m.data.context.date}` : ""}</span>}
                    </div>
                    {m.data.notice && <div className="hint">{m.data.notice}</div>}
                    {m.data.route && <div className="card" style={{ padding: 16 }}><strong>{t("Route")} {m.data.route.code}</strong><Timeline stops={m.data.route.stops} /></div>}
                    {m.data.cards?.slice(0, 6).map((j: any) => <JourneyCard key={j.id} journey={j} compact />)}
                    {m.data.cards?.length > 6 && <span className="hint">{t("Showing 6 of {count}. Open Search Buses for the full list.").replace("{count}", String(m.data.cards.length))}</span>}
                  </>
                )}
              </div>
            ))}
            {busy && <div className="msg bot"><div className="bubble"><span className="dots" role="status" aria-label="Assistant is typing"><span /><span /><span /></span></div></div>}
            <div ref={end} />
          </div>
          <div>
            <div className="chips" style={{ padding: "10px 14px 0" }}>{chips.map((c) => <button key={c} className="chip" onClick={() => send(c)} disabled={busy}>{c}</button>)}</div>
            <form className="chat-input" onSubmit={submit} style={{ background: "transparent", borderTop: 0 }}>
              <label htmlFor="chat-q" className="sr-only">{t("Your question")}</label>
              <input id="chat-q" className="input" value={text} maxLength={500} onChange={(e) => setText(e.target.value)} placeholder={t("e.g. Which services run from Bengaluru to Mysuru in the morning?")} autoComplete="off" />
              <button className="btn btn-dark" type="submit" disabled={busy || !text.trim()}><Send size={16} /> {t("Send")}</button>
            </form>
          </div>
        </div>
        <p className="hint" style={{ marginTop: 12 }}>{t("The assistant never sees your account or the full database, only the few records retrieved for your question.")}</p>
      </div>
    </>
  );
}
