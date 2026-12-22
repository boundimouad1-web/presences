import { useState } from "react";
import { Pencil, Plus, Power, Trash2 } from "lucide-react";
import { api } from "../api";
import { useAuth } from "../auth";
import { useApi, useLive } from "../live";
import { Badge, Card, ErrorNote, Field, Modal, PageTitle, Table, Col } from "../ui";
import { DAYS, ROLES } from "../utils";

const EMPTY = { username: "", password: "", first_name: "", last_name: "", role: "agent", team_id: "", manager_id: "", hire_date: "", shift_start: "08:00", shift_end: "17:00", work_days: [1, 2, 3, 4, 5], can_decide_breaks: false, active: true };

export default function Agents() {
  const { user } = useAuth(); const { toast } = useLive();
  const admin = user!.role === "admin";
  const users = useApi<any[]>("/users"); const teams = useApi<any[]>("/teams");
  const [tab, setTab] = useState<"agents" | "teams">("agents");
  const [form, setForm] = useState<any>(null); const [editId, setEditId] = useState<number | null>(null); const [err, setErr] = useState("");
  const [teamName, setTeamName] = useState("");
  const managers = (users.data || []).filter((u) => u.role === "manager" || u.role === "admin");
  const set = (k: string, v: any) => setForm({ ...form, [k]: v });
  const openNew = () => { setForm({ ...EMPTY }); setEditId(null); setErr(""); };
  const openEdit = (u: any) => { setForm({ ...u, password: "", team_id: u.team_id ?? "", manager_id: u.manager_id ?? "", hire_date: u.hire_date ?? "" }); setEditId(u.id); setErr(""); };
  const save = async () => {
    const body = { ...form, password: form.password || null, team_id: form.team_id ? +form.team_id : null, manager_id: form.manager_id ? +form.manager_id : null, hire_date: form.hire_date || null };
    try { await api(editId ? `/users/${editId}` : "/users", { method: editId ? "PUT" : "POST", body }); setForm(null); users.reload(); teams.reload(); toast("ok", "Compte enregistré."); }
    catch (e: any) { setErr(e.message); }
  };
  const run = async (fn: () => Promise<any>) => { try { await fn(); users.reload(); teams.reload(); } catch (e: any) { toast("error", e.message); } };

  const cols: Col<any>[] = [
    { key: "name", label: "Nom", render: (u) => <div><div className="font-medium">{u.first_name} {u.last_name}</div><div className="text-xs text-slate-500">@{u.username}</div></div>, text: (u) => u.first_name + u.last_name + u.username },
    { key: "role", label: "Rôle", render: (u) => <Badge tone={u.role === "admin" ? "indigo" : u.role === "manager" ? "sky" : "slate"}>{ROLES[u.role]}</Badge>, text: (u) => ROLES[u.role] },
    { key: "team_name", label: "Équipe", render: (u) => u.team_name || "--" },
    { key: "shift", label: "Horaire", render: (u) => `${u.shift_start} – ${u.shift_end}`, text: () => "" },
    { key: "days", label: "Jours", render: (u) => u.work_days.map((d: number) => DAYS[d - 1]).join(" "), text: () => "" },
    { key: "hire_date", label: "Recrutement", render: (u) => u.hire_date ? new Date(u.hire_date).toLocaleDateString("fr-FR") : "--", text: () => "" },
    { key: "active", label: "Compte", render: (u) => <Badge tone={u.active ? "emerald" : "rose"}>{u.active ? "Actif" : "Désactivé"}</Badge>, text: (u) => (u.active ? "Actif" : "Désactivé") },
    ...(admin ? [{ key: "act", label: "Actions", text: () => "", render: (u: any) => (
      <div className="flex gap-1.5">
        <button className="btn-ghost !p-1.5" title="Modifier" onClick={() => openEdit(u)}><Pencil size={14} /></button>
        <button className="btn-ghost !p-1.5" title={u.active ? "Désactiver" : "Activer"} onClick={() => run(() => api(`/users/${u.id}/toggle`, { method: "POST" }))}><Power size={14} /></button>
        <button className="btn-ghost !p-1.5 text-rose-600" title="Supprimer" onClick={() => confirm(`Supprimer définitivement ${u.first_name} ${u.last_name} et tout son historique ?`) && run(() => api(`/users/${u.id}`, { method: "DELETE" }))}><Trash2 size={14} /></button>
      </div>) }] : []),
  ];
  return (
    <div className="space-y-5">
      <PageTitle title="Agents et équipes" action={admin && tab === "agents" ? <button className="btn-primary" onClick={openNew}><Plus size={16} />Nouveau compte</button> : undefined} />
      <div className="flex gap-2">{(["agents", "teams"] as const).map((t) => <button key={t} className={tab === t ? "btn-primary" : "btn-ghost"} onClick={() => setTab(t)}>{t === "agents" ? "Comptes" : "Équipes et services"}</button>)}</div>
      {tab === "agents" ? <Card><Table cols={cols} rows={users.data || []} /></Card> : (
        <Card title="Équipes et services">
          {admin && <div className="flex gap-2 p-4"><input className="input max-w-xs" placeholder="Nom de la nouvelle équipe" value={teamName} onChange={(e) => setTeamName(e.target.value)} />
            <button className="btn-primary" onClick={() => run(async () => { await api("/teams", { method: "POST", body: { name: teamName } }); setTeamName(""); })}>Ajouter</button></div>}
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {(teams.data || []).map((t) => (
              <div key={t.id} className="flex items-center justify-between px-4 py-3"><div><span className="font-medium">{t.name}</span> <span className="text-xs text-slate-500">{t.agents} agent(s)</span></div>
                {admin && <div className="flex gap-1.5">
                  <button className="btn-ghost !p-1.5" onClick={() => { const n = prompt("Nouveau nom de l'équipe", t.name); if (n) run(() => api(`/teams/${t.id}`, { method: "PUT", body: { name: n } })); }}><Pencil size={14} /></button>
                  <button className="btn-ghost !p-1.5 text-rose-600" onClick={() => confirm(`Supprimer l'équipe « ${t.name} » ?`) && run(() => api(`/teams/${t.id}`, { method: "DELETE" }))}><Trash2 size={14} /></button></div>}</div>
            ))}
            {!teams.data?.length && <div className="p-8 text-center text-sm text-slate-500">Aucune équipe. Créez-en une pour regrouper vos agents.</div>}
          </div>
        </Card>
      )}
      <Modal open={!!form} title={editId ? "Modifier le compte" : "Nouveau compte"} onClose={() => setForm(null)}>
        {form && <div className="space-y-3"><ErrorNote msg={err} />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Prénom"><input className="input" value={form.first_name} onChange={(e) => set("first_name", e.target.value)} /></Field>
            <Field label="Nom"><input className="input" value={form.last_name} onChange={(e) => set("last_name", e.target.value)} /></Field>
            <Field label="Identifiant"><input className="input" value={form.username} onChange={(e) => set("username", e.target.value)} /></Field>
            <Field label={editId ? "Nouveau mot de passe (laisser vide pour conserver)" : "Mot de passe (8 caractères min.)"}><input type="password" className="input" autoComplete="new-password" value={form.password} onChange={(e) => set("password", e.target.value)} /></Field>
            <Field label="Rôle"><select className="input" value={form.role} onChange={(e) => set("role", e.target.value)}>{Object.entries(ROLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
            <Field label="Équipe / service"><select className="input" value={form.team_id} onChange={(e) => set("team_id", e.target.value)}><option value="">Aucune</option>{(teams.data || []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>
            {form.role === "agent" && <Field label="Responsable"><select className="input" value={form.manager_id} onChange={(e) => set("manager_id", e.target.value)}><option value="">Aucun</option>{managers.map((m) => <option key={m.id} value={m.id}>{m.first_name} {m.last_name}</option>)}</select></Field>}
            {form.role === "manager" && <label className="flex items-center gap-2 pt-6 text-sm"><input type="checkbox" checked={form.can_decide_breaks} onChange={(e) => set("can_decide_breaks", e.target.checked)} />Peut accepter / refuser les pauses</label>}
            <Field label="Date de recrutement"><input type="date" className="input" value={form.hire_date} onChange={(e) => set("hire_date", e.target.value)} /></Field>
            <Field label="Début de service"><input type="time" className="input" value={form.shift_start} onChange={(e) => set("shift_start", e.target.value)} /></Field>
            <Field label="Fin de service"><input type="time" className="input" value={form.shift_end} onChange={(e) => set("shift_end", e.target.value)} /></Field>
          </div>
          <div><span className="label">Jours de travail</span><div className="flex flex-wrap gap-2">{DAYS.map((d, i) => { const on = form.work_days.includes(i + 1);
            return <button key={d} type="button" className={on ? "btn-primary !py-1" : "btn-ghost !py-1"} onClick={() => set("work_days", on ? form.work_days.filter((x: number) => x !== i + 1) : [...form.work_days, i + 1])}>{d}</button>; })}</div></div>
          <div className="flex justify-end gap-2 pt-2"><button className="btn-ghost" onClick={() => setForm(null)}>Annuler</button><button className="btn-primary" onClick={save}>Enregistrer</button></div></div>}
      </Modal>
    </div>
  );
}
