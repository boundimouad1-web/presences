import { createContext, ReactNode, useCallback, useContext, useEffect, useRef, useState } from "react";
import { api, getToken } from "./api";
import { useAuth } from "./auth";

export type Toast = { id: number; kind: string; message: string };
type Ctx = { tick: number; connected: boolean; toasts: Toast[]; toast: (kind: string, message: string) => void; dismiss: (id: number) => void };
const LiveCtx = createContext<Ctx>(null as any);
export const useLive = () => useContext(LiveCtx);

function beep() {
  try {
    const ac = new AudioContext(); const o = ac.createOscillator(); const g = ac.createGain();
    o.connect(g); g.connect(ac.destination); o.frequency.value = 880; g.gain.value = 0.05;
    o.start(); o.stop(ac.currentTime + 0.15);
  } catch {}
}

export function LiveProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [tick, setTick] = useState(0);
  const [connected, setConnected] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const seq = useRef(0);
  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const toast = useCallback((kind: string, message: string) => {
    const id = ++seq.current;
    setToasts((t) => [...t.slice(-3), { id, kind, message }]);
    setTimeout(() => dismiss(id), 7000);
  }, [dismiss]);

  useEffect(() => {
    if (!user) return;
    let ws: WebSocket | null = null, stop = false, retry: any, ping: any;
    const connect = () => {
      ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws?token=${getToken()}`);
      ws.onopen = () => { setConnected(true); ping = setInterval(() => ws?.readyState === 1 && ws.send("ping"), 25000); };
      ws.onmessage = (e) => {
        const m = JSON.parse(e.data);
        setTick((t) => t + 1);
        if (m.type === "notification") { toast(m.kind, m.message); beep(); }
      };
      ws.onclose = () => { setConnected(false); clearInterval(ping); if (!stop) retry = setTimeout(connect, 3000); };
    };
    connect();
    const poll = setInterval(() => setTick((t) => t + 1), 30000); // filet de sécurité
    return () => { stop = true; ws?.close(); clearTimeout(retry); clearInterval(poll); clearInterval(ping); };
  }, [user?.id]);

  return <LiveCtx.Provider value={{ tick, connected, toasts, toast, dismiss }}>{children}</LiveCtx.Provider>;
}

/** Charge une ressource et la recharge à chaque événement temps réel. */
export function useApi<T = any>(path: string | null, params?: Record<string, any>, live = true) {
  const { tick } = useLive();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const key = JSON.stringify(params || {});
  const load = useCallback(() => {
    if (!path) return;
    api<T>(path, { params }).then((d) => { setData(d); setError(""); }).catch((e) => setError(e.message));
  }, [path, key]);
  useEffect(() => { load(); }, [load, live ? tick : 0]);
  return { data, error, reload: load, setData };
}

/** Horloge synchronisée sur celle du serveur (évite toute manipulation de l'heure du poste). */
export function useServerNow(serverIso?: string) {
  const [, setT] = useState(0);
  const ref = useRef({ iso: "", off: 0 });
  if (serverIso && ref.current.iso !== serverIso) ref.current = { iso: serverIso, off: Date.parse(serverIso) - Date.now() };
  useEffect(() => { const i = setInterval(() => setT((x) => x + 1), 1000); return () => clearInterval(i); }, []);
  return Date.now() + ref.current.off;
}
