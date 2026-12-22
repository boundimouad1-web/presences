import { useState } from "react";
import { Download } from "lucide-react";
import { download } from "../api";
import { useApi } from "../live";
import { Card, ErrorNote, Field, PageTitle } from "../ui";
import { isoDay } from "../utils";

export default function Reports() {
  const agents = useApi<any[]>("/users", undefined, false); const teams = useApi<any[]>("/teams", undefined, false);
  const [mode, setMode] = useState("day"); const [day, setDay] = useState(isoDay()); const [start, setStart] = useState(isoDay()); const [end, setEnd] = useState(isoDay());
  const [uid, setUid] = useState(""); const [tid, setTid] = useState(""); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const go = async () => { setBusy(true); setErr(""); try { await download("/reports/export", { mode, day, start, end, user_id: uid, team_id: tid }); } catch (e: any) { setErr(e.message); } finally { setBusy(false); } };
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <PageTitle title="Rapports Excel" sub="Le fichier contient le détail des pointages et des pauses, plus les statistiques par jour, semaine, mois, agent et équipe." />
      <Card><div className="space-y-4 p-5"><ErrorNote msg={err} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Agent"><select className="input" value={uid} onChange={(e) => setUid(e.target.value)}><option value="">Tous les agents</option>{(agents.data || []).filter((a) => a.role === "agent").map((a) => <option key={a.id} value={a.id}>{a.last_name} {a.first_name}</option>)}</select></Field>
          <Field label="Équipe"><select className="input" value={tid} onChange={(e) => setTid(e.target.value)}><option value="">Toutes les équipes</option>{(teams.data || []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>
          <Field label="Période"><select className="input" value={mode} onChange={(e) => setMode(e.target.value)}><option value="day">Une date précise</option><option value="week">Une semaine</option><option value="month">Un mois</option><option value="custom">Période personnalisée</option></select></Field>
          {mode !== "custom" ? <Field label={mode === "day" ? "Date" : mode === "week" ? "Un jour de la semaine voulue" : "Un jour du mois voulu"}><input type="date" className="input" value={day} onChange={(e) => setDay(e.target.value)} /></Field> : (
            <div className="grid grid-cols-2 gap-3"><Field label="Du"><input type="date" className="input" value={start} onChange={(e) => setStart(e.target.value)} /></Field><Field label="Au"><input type="date" className="input" value={end} onChange={(e) => setEnd(e.target.value)} /></Field></div>)}
        </div>
        <button className="btn-primary" disabled={busy} onClick={go}><Download size={16} />{busy ? "Génération…" : "Télécharger le fichier Excel (.xlsx)"}</button>
      </div></Card>
    </div>
  );
}
