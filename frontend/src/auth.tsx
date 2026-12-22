import { createContext, ReactNode, useContext, useEffect, useState } from "react";
import { api, getToken, setToken } from "./api";

export type User = {
  id: number; username: string; first_name: string; last_name: string; role: "admin" | "manager" | "agent";
  team_id: number | null; team_name: string | null; manager_id: number | null; hire_date: string | null;
  shift_start: string; shift_end: string; work_days: number[]; active: boolean; can_decide_breaks: boolean;
};
type Ctx = { user: User | null; loading: boolean; login: (u: string, p: string) => Promise<void>; logout: () => Promise<void> };
const AuthCtx = createContext<Ctx>(null as any);
export const useAuth = () => useContext(AuthCtx);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(!!getToken());
  useEffect(() => {
    if (getToken()) api<User>("/auth/me").then(setUser).catch(() => setToken(null)).finally(() => setLoading(false));
  }, []);
  const login = async (username: string, password: string) => {
    const r = await api<{ token: string; user: User }>("/auth/login", { method: "POST", body: { username, password } });
    setToken(r.token);
    setUser(r.user);
  };
  const logout = async () => {
    try { await api("/auth/logout", { method: "POST" }); } catch {}
    setToken(null);
    setUser(null);
  };
  return <AuthCtx.Provider value={{ user, loading, login, logout }}>{children}</AuthCtx.Provider>;
}
