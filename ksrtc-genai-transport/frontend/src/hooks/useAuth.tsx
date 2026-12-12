import { createContext, useCallback, useContext, useEffect, useState, ReactNode } from "react";
import { api, getToken, setToken } from "../services/api";

export type User = { id: number; email: string; name: string; phone: string | null; role: string };
type AuthCtx = {
  user: User | null; loading: boolean; isAdmin: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, phone: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
};
const Ctx = createContext<AuthCtx>(null as any);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(!!getToken());

  useEffect(() => {
    if (!getToken()) return;
    api.get<User>("/auth/me").then(setUser).catch(() => setToken(null)).finally(() => setLoading(false));
  }, []);

  const accept = (r: { access_token: string; user: User }) => { setToken(r.access_token); setUser(r.user); };
  const login = useCallback(async (email: string, password: string) => accept(await api.post("/auth/login", { email, password })), []);
  const register = useCallback(async (name: string, email: string, phone: string, password: string) => accept(await api.post("/auth/register", { name, email, phone, password })), []);
  const logout = useCallback(async () => {
    try { await api.post("/auth/logout"); } catch { /* token may already be invalid */ }
    setToken(null);
    setUser(null);
  }, []);

  return <Ctx.Provider value={{ user, loading, isAdmin: user?.role === "admin", login, register, logout }}>{children}</Ctx.Provider>;
}
export const useAuth = () => useContext(Ctx);
