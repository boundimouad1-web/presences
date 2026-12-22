const KEY = "presences_token";
export const getToken = () => sessionStorage.getItem(KEY) || "";
export const setToken = (t: string | null) => (t ? sessionStorage.setItem(KEY, t) : sessionStorage.removeItem(KEY));

type Opts = { method?: string; body?: unknown; params?: Record<string, any> };

function qs(params?: Record<string, any>) {
  if (!params) return "";
  const p = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => v !== undefined && v !== null && v !== "" && p.set(k, String(v)));
  const s = p.toString();
  return s ? "?" + s : "";
}

async function errorOf(r: Response): Promise<string> {
  try {
    const j = await r.json();
    if (typeof j.detail === "string") return j.detail;
    if (Array.isArray(j.detail)) return "Données invalides : " + j.detail.map((d: any) => `${(d.loc || []).slice(1).join(".")} ${d.msg}`).join(" ; ");
  } catch {}
  return `Erreur ${r.status}`;
}

export async function api<T = any>(path: string, o: Opts = {}): Promise<T> {
  const r = await fetch("/api" + path + qs(o.params), {
    method: o.method || "GET",
    headers: { "Content-Type": "application/json", ...(getToken() ? { Authorization: "Bearer " + getToken() } : {}) },
    body: o.body !== undefined ? JSON.stringify(o.body) : undefined,
  });
  if (r.status === 401 && !path.startsWith("/auth/login")) {
    setToken(null);
    window.location.href = "/";
    throw new Error("Session expirée");
  }
  if (!r.ok) throw new Error(await errorOf(r));
  return r.json();
}

export async function download(path: string, params: Record<string, any>) {
  const r = await fetch("/api" + path + qs(params), { headers: { Authorization: "Bearer " + getToken() } });
  if (!r.ok) throw new Error(await errorOf(r));
  const name = /filename="(.+?)"/.exec(r.headers.get("Content-Disposition") || "")?.[1] || "rapport.xlsx";
  const url = URL.createObjectURL(await r.blob());
  const a = document.createElement("a");
  a.href = url; a.download = name; a.click();
  URL.revokeObjectURL(url);
}
