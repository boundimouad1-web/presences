import { useState } from "react";
import { Pencil } from "lucide-react";
import { api } from "../api";
import { useAuth } from "../auth";
import { useApi, useLive } from "../live";
import { Card, ErrorNote, Field, Modal, PageTitle, Table, Col } from "../ui";
import { addDays, fmtDay, fmtHM, fmtTime, isoDay } from "../utils";

const toLocalInput = (iso?: string | null) => { if (!iso) return ""; const d = new Date(iso); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 19); };

export default function History() {
  const { user } = useAuth(); const { toast } = useLive();
  const staff = user!.role !== "agent";
  const [start, setStart] = useState(addDays(isoDay(), -30)); const [end, setEnd] = useState(isoDay());
  const [uid, setUid] = useState(""); const [tid, setTid] = useState("");
  const agents = useApi<any[]>(staff ? "/users" : null, undefined, false);
  const teams = useApi<any[]>(staff ? "/teams" : null, undefined, false);
  const cfg = useApi<any[]>("/break-config", undefined, false);
  const { data, reload } = useApi<any[]>("/attendance", { start, end, user_id: uid, team_id: tid });
  const [edit, setEdit] = useState<any>(null); const [ci, setCi] = useState(""); const [co, setCo] = useState(""); const [reason, setReason] = useState(""); const [err, setErr] = useState("");
  const open = (r: any) => { setEdit(r); setCi(toLocalInput(r.check_in)); setCo(toLocalInput(r.check_out)); setReason(""); setErr(""); };
  const save = async () => {
    try {
      await api(`/attendance/${edit.id}`, { method: "PUT", body: { check_in: new Date(ci).toISOString(), check_out: co ? new Date(co).toISOString() : null, reason } });
      setEdit(null); reload(); toast("ok", "Pointage corrigé et tracé dans le journal d'audit.");
    } catch (e: any) { setErr(e.message); }
  };
  const cols: Col<any>[] = [
    { key: "day", label: "Date", render: (r) => fmtDay(r.day) },
    ...(staff ? [{ key: "name", label: "Agent", render: (r: any) => <div><div className="font-medium">{r.name}</div><div className="text-xs text-slate-500">{r.team}</div></div>, text: (r: any) => r.name + r.team }] : []),
    { key: "check_in", label: "Arrivée", render: (r) => fmtTime(r.check_in), text: () => "" },
    { key: "check_out", label: "Départ", render: (r) => fmtTime(r.check_out), text: () => "" },
    ...(cfg.data || []).map((c): Col<any> => ({ key: c.code, label: c.label, text: () => "",
      render: (r) => { const b = r.breaks[c.code]; return b ? <span className={b.exceeded ? "text-rose-600" : ""}>{fmtTime(b.start).slice(0, 5)}→{b.end ? fmtTime(b.end).slice(0, 5) : "…"} ({Math.round(b.seconds / 60)} min)</span> : "--"; } })),
    { key: "break_s", label: "Total pauses", render: (r) => fmtHM(r.break_s), text: () => "" },
    { key: "present_s", label: "Présence", render: (r) => fmtHM(r.present_s), text: () => "" },
    { key: "effective_s", label: "Effectif", render: (r) => fmtHM(r.effective_s), text: () => "" },
    { key: "planned_s", label: "Prévu", render: (r) => fmtHM(r.planned_s), text: () => "" },
    { key: "late_min", label: "Retard", render: (r) => r.late_min ? <span className="text-rose-600">{r.late_min} min</span> : "--", text: () => "" },
    { key: "overtime_min", label: "Heures sup.", render: (r) => r.overtime_min ? `${r.overtime_min} min` : "--", text: () => "" },
    ...(user!.role === "admin" ? [{ key: "edit", label: "", render: (r: any) => <button className="btn-ghost !p-1.5" title="Corriger" onClick={() => open(r)}><Pencil size={14} /></button>, text: () => "" }] : []),
  ];
  return (
    <div className="space-y-5">
      <PageTitle title={staff ? "Historique des présences" : "Mon historique"} sub="Heures prévues, heures réelles, pauses, retards et heures supplémentaires." />
      <Card>
        <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Du"><input type="date" className="input" value={start} onChange={(e) => setStart(e.target.value)} /></Field>
          <Field label="Au"><input type="date" className="input" value={end} onChange={(e) => setEnd(e.target.value)} /></Field>
          {staff && <Field label="Agent"><select className="input" value={uid} onChange={(e) => setUid(e.target.value)}><option value="">Tous</option>
            {(agents.data || []).filter((a) => a.role === "agent").map((a) => <option key={a.id} value={a.id}>{a.last_name} {a.first_name}</option>)}</select></Field>}
          {staff && <Field label="Équipe"><select className="input" value={tid} onChange={(e) => setTid(e.target.value)}><option value="">Toutes</option>
            {(teams.data || []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>}
        </div>
        <Table cols={cols} rows={data || []} />
      </Card>
      <Modal open={!!edit} title={edit ? `Corriger le pointage – ${edit.name}, ${fmtDay(edit.day)}` : ""} onClose={() => setEdit(null)}>
        <div className="space-y-3"><ErrorNote msg={err} />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Arrivée"><input type="datetime-local" step={1} className="input" value={ci} onChange={(e) => setCi(e.target.value)} /></Field>
            <Field label="Départ (vide = journée en cours)"><input type="datetime-local" step={1} className="input" value={co} onChange={(e) => setCo(e.target.value)} /></Field></div>
          <Field label="Motif de la correction (obligatoire, tracé dans l'audit)"><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
          <div className="flex justify-end gap-2"><button className="btn-ghost" onClick={() => setEdit(null)}>Annuler</button><button className="btn-primary" onClick={save}>Enregistrer la correction</button></div></div>
      </Modal>
    </div>
  );
}
