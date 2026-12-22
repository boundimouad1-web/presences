import { useEffect, useState } from "react";
import { api } from "../api";
import { useAuth } from "../auth";
import { useApi, useLive } from "../live";
import { Card, ErrorNote, Field, PageTitle } from "../ui";

function BreakRow({ c, onSaved }: { c: any; onSaved: () => void }) {
  const { toast } = useLive(); const [f, setF] = useState(c);
  useEffect(() => setF(c), [c]);
  const save = async () => { try { await api(`/break-config/${c.code}`, { method: "PUT", body: { ...f, minutes: +f.minutes } }); toast("ok", "Pause enregistrée."); onSaved(); } catch (e: any) { toast("error", e.message); } };
  return (
    <div className="grid gap-3 p-4 sm:grid-cols-5">
      <Field label="Nom"><input className="input" value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} /></Field>
      <Field label="Durée (min)"><input type="number" min={1} max={240} className="input" value={f.minutes} onChange={(e) => setF({ ...f, minutes: e.target.value })} /></Field>
      <Field label="Période : de"><input type="time" className="input" value={f.window_start} onChange={(e) => setF({ ...f, window_start: e.target.value })} /></Field>
      <Field label="à"><input type="time" className="input" value={f.window_end} onChange={(e) => setF({ ...f, window_end: e.target.value })} /></Field>
      <div className="flex items-end"><button className="btn-primary w-full" onClick={save}>Enregistrer</button></div>
    </div>
  );
}

export default function SettingsPage() {
  const { user } = useAuth(); const { toast } = useLive();
  const cfg = useApi<any[]>("/break-config", undefined, false);
  const [cur, setCur] = useState(""); const [nw, setNw] = useState(""); const [nw2, setNw2] = useState(""); const [err, setErr] = useState("");
  const change = async () => {
    if (nw !== nw2) return setErr("Les deux mots de passe ne correspondent pas.");
    try { await api("/auth/change-password", { method: "POST", body: { current_password: cur, new_password: nw } }); setCur(""); setNw(""); setNw2(""); setErr(""); toast("ok", "Mot de passe modifié."); }
    catch (e: any) { setErr(e.message); }
  };
  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <PageTitle title="Paramètres" />
      <Card title="Mon compte"><div className="space-y-3 p-4"><ErrorNote msg={err} />
        <div className="text-sm text-slate-500">Connecté en tant que <b>{user!.username}</b>. Choisissez un mot de passe d'au moins 8 caractères.</div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Mot de passe actuel"><input type="password" autoComplete="current-password" className="input" value={cur} onChange={(e) => setCur(e.target.value)} /></Field>
          <Field label="Nouveau mot de passe"><input type="password" autoComplete="new-password" className="input" value={nw} onChange={(e) => setNw(e.target.value)} /></Field>
          <Field label="Confirmation"><input type="password" autoComplete="new-password" className="input" value={nw2} onChange={(e) => setNw2(e.target.value)} /></Field></div>
        <button className="btn-primary" onClick={change}>Changer mon mot de passe</button></div></Card>
      <Card title="Pauses : durées et périodes autorisées">
        {user!.role === "admin" ? <><p className="px-4 pt-3 text-sm text-slate-500">Un agent ne peut demander une pause que pendant sa période. Pour supprimer cette contrainte, indiquez 00:00 – 23:59.</p>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">{(cfg.data || []).map((c) => <BreakRow key={c.code} c={c} onSaved={cfg.reload} />)}</div></>
          : <div className="divide-y divide-slate-100 text-sm dark:divide-slate-800">{(cfg.data || []).map((c) => <div key={c.code} className="px-4 py-3">{c.label} : {c.minutes} min, entre {c.window_start} et {c.window_end}</div>)}</div>}
      </Card>
    </div>
  );
}
