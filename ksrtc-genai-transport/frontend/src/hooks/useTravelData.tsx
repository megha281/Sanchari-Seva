import { createContext, useCallback, useContext, useEffect, useState, ReactNode } from "react";
import { api } from "../services/api";
import { useAuth } from "./useAuth";

export type Saved = { id: string | number; source: string; destination: string; service_no: string; label: string };
export type Recent = { id: string | number; source: string; destination: string; travel_date?: string | null; period?: string | null };
export type Prefs = { preferred_period: string | null; direct_only: boolean; ranking: string; max_duration_min: number | null };
export const DEFAULT_PREFS: Prefs = { preferred_period: null, direct_only: false, ranking: "fastest", max_duration_min: null };

const read = <T,>(k: string, d: T): T => { try { return JSON.parse(localStorage.getItem(k) || "") as T; } catch { return d; } };
const write = (k: string, v: any) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* ignore */ } };

type Ctx = {
  saved: Saved[]; recent: Recent[]; prefs: Prefs; persisted: "account" | "this device";
  isSaved: (s: string, d: string, svc?: string) => Saved | undefined;
  toggleSaved: (s: string, d: string, svc?: string, label?: string) => Promise<boolean>;
  removeSaved: (id: string | number) => Promise<void>;
  addRecent: (r: Omit<Recent, "id">) => Promise<void>;
  clearRecent: () => Promise<void>;
  savePrefs: (p: Prefs) => Promise<void>;
};
const C = createContext<Ctx>(null as any);

/** Saved routes, recent searches and preferences: in the database for signed-in users, in localStorage for guests. */
export function TravelDataProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [saved, setSaved] = useState<Saved[]>([]);
  const [recent, setRecent] = useState<Recent[]>([]);
  const [prefs, setPrefs] = useState<Prefs>(DEFAULT_PREFS);

  useEffect(() => {
    if (user) {
      api.get("/me/saved-routes").then((r) => setSaved(r.items)).catch(() => setSaved([]));
      api.get("/me/recent-searches").then((r) => setRecent(r.items)).catch(() => setRecent([]));
      api.get("/me/preferences").then(setPrefs).catch(() => setPrefs(DEFAULT_PREFS));
    } else {
      setSaved(read("ksrtc_saved", []));
      setRecent(read("ksrtc_recent", []));
      setPrefs({ ...DEFAULT_PREFS, ...read("ksrtc_prefs", {}) });
    }
  }, [user?.id]);

  const isSaved = useCallback((s: string, d: string, svc = "") => saved.find((x) => x.source === s && x.destination === d && (x.service_no || "") === svc), [saved]);

  const toggleSaved: Ctx["toggleSaved"] = async (s, d, svc = "", label = "") => {
    const found = isSaved(s, d, svc);
    if (found) { await removeSaved(found.id); return false; }
    if (user) {
      const row = await api.post("/me/saved-routes", { source: s, destination: d, service_no: svc, label });
      setSaved((x) => [row, ...x.filter((y) => y.id !== row.id)]);
    } else {
      const next = [{ id: `g${Date.now()}`, source: s, destination: d, service_no: svc, label }, ...saved];
      setSaved(next); write("ksrtc_saved", next);
    }
    return true;
  };
  const removeSaved = async (id: string | number) => {
    if (user) await api.del(`/me/saved-routes/${id}`);
    const next = saved.filter((x) => x.id !== id);
    setSaved(next);
    if (!user) write("ksrtc_saved", next);
  };
  const addRecent: Ctx["addRecent"] = async (r) => {
    const same = (x: Recent) => x.source === r.source && x.destination === r.destination && (x.travel_date || null) === (r.travel_date || null) && (x.period || null) === (r.period || null);
    if (user) {
      try { await api.post("/me/recent-searches", { source: r.source, destination: r.destination, travel_date: r.travel_date || null, period: r.period || null }); setRecent((await api.get("/me/recent-searches")).items); } catch { /* non-critical */ }
    } else {
      const next = [{ ...r, id: `g${Date.now()}` }, ...recent.filter((x) => !same(x))].slice(0, 20);
      setRecent(next); write("ksrtc_recent", next);
    }
  };
  const clearRecent = async () => {
    if (user) await api.del("/me/recent-searches");
    setRecent([]);
    if (!user) write("ksrtc_recent", []);
  };
  const savePrefs = async (p: Prefs) => {
    if (user) await api.put("/me/preferences", p);
    else write("ksrtc_prefs", p);
    setPrefs(p);
  };

  return <C.Provider value={{ saved, recent, prefs, persisted: user ? "account" : "this device", isSaved, toggleSaved, removeSaved, addRecent, clearRecent, savePrefs }}>{children}</C.Provider>;
}
export const useTravelData = () => useContext(C);
