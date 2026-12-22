import { FormEvent, useState } from "react";
import { Clock } from "lucide-react";
import { useAuth } from "../auth";
import { ErrorNote } from "../ui";

export default function Login() {
  const { login } = useAuth();
  const [u, setU] = useState(""); const [p, setP] = useState(""); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setErr("");
    try { await login(u, p); } catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="hidden flex-col justify-between bg-brand-900 p-12 text-white lg:flex">
        <div className="flex items-center gap-2 text-lg font-semibold"><Clock size={22} />Présences</div>
        <div><h1 className="max-w-md text-4xl font-semibold leading-tight">Chaque arrivée, chaque pause, au bon moment.</h1>
          <p className="mt-4 max-w-md text-slate-300">Pointage, validation des pauses et suivi des équipes en temps réel, sur votre réseau local.</p></div>
        <p className="text-sm text-slate-400">Plateforme hébergée sur votre réseau interne</p>
      </div>
      <div className="flex items-center justify-center p-6">
        <form onSubmit={submit} className="w-full max-w-sm space-y-4">
          <div><h2 className="text-2xl font-semibold">Connexion</h2><p className="text-sm text-slate-500">Saisissez votre identifiant et votre mot de passe.</p></div>
          <ErrorNote msg={err} />
          <label className="block"><span className="label">Identifiant</span><input className="input" autoFocus autoComplete="username" value={u} onChange={(e) => setU(e.target.value)} required /></label>
          <label className="block"><span className="label">Mot de passe</span><input className="input" type="password" autoComplete="current-password" value={p} onChange={(e) => setP(e.target.value)} required /></label>
          <button className="btn-primary w-full" disabled={busy}>{busy ? "Connexion…" : "Se connecter"}</button>
        </form>
      </div>
    </div>
  );
}
