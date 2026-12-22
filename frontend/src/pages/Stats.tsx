import { useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useApi } from "../live";
import { Card, Field, PageTitle, Table, Col } from "../ui";
import { fmtHM, isoDay, monthStart } from "../utils";

const GROUPS: [string, string][] = [["day", "Par jour"], ["week", "Par semaine"], ["month", "Par mois"], ["agent", "Par agent"], ["team", "Par équipe"]];

export default function Stats() {
  const [start, setStart] = useState(monthStart()); const [end, setEnd] = useState(isoDay()); const [group, setGroup] = useState("day"); const [uid, setUid] = useState(""); const [tid, setTid] = useState("");
  const agents = useApi<any[]>("/users", undefined, false); const teams = useApi<any[]>("/teams", undefined, false);
  const { data } = useApi<any[]>("/stats", { start, end, group, user_id: uid, team_id: tid });
  const h = (s: number) => Math.round((s / 3600) * 10) / 10;
  const chart = (data || []).map((r) => ({ key: r.key, Effectif: h(r.effective_s), Pauses: h(r.break_s), Prévu: h(r.planned_s) }));
  const cols: Col<any>[] = [
    { key: "key", label: GROUPS.find((g) => g[0] === group)![1].replace("Par ", "") },
    { key: "pointages", label: "Pointages" },
    { key: "present_s", label: "Présence", render: (r) => fmtHM(r.present_s), text: () => "" },
    { key: "break_s", label: "Pauses", render: (r) => fmtHM(r.break_s), text: () => "" },
    { key: "effective_s", label: "Travail effectif", render: (r) => fmtHM(r.effective_s), text: () => "" },
    { key: "planned_s", label: "Prévu", render: (r) => fmtHM(r.planned_s), text: () => "" },
    { key: "late_count", label: "Retards", render: (r) => `${r.late_count} (${r.late_min} min)`, text: () => "" },
    { key: "overtime_min", label: "Heures sup.", render: (r) => `${r.overtime_min} min`, text: () => "" },
    { key: "overruns", label: "Dépassements de pause" },
  ];
  return (
    <div className="space-y-5">
      <PageTitle title="Statistiques" sub="Comparez les heures prévues et réelles par jour, semaine, mois, agent ou équipe." />
      <Card><div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5">
        <Field label="Du"><input type="date" className="input" value={start} onChange={(e) => setStart(e.target.value)} /></Field>
        <Field label="Au"><input type="date" className="input" value={end} onChange={(e) => setEnd(e.target.value)} /></Field>
        <Field label="Regrouper"><select className="input" value={group} onChange={(e) => setGroup(e.target.value)}>{GROUPS.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        <Field label="Agent"><select className="input" value={uid} onChange={(e) => setUid(e.target.value)}><option value="">Tous</option>{(agents.data || []).filter((a) => a.role === "agent").map((a) => <option key={a.id} value={a.id}>{a.last_name} {a.first_name}</option>)}</select></Field>
        <Field label="Équipe"><select className="input" value={tid} onChange={(e) => setTid(e.target.value)}><option value="">Toutes</option>{(teams.data || []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>
      </div></Card>
      <Card title="Heures (en heures)"><div className="h-72 p-4"><ResponsiveContainer><BarChart data={chart}><CartesianGrid strokeDasharray="3 3" strokeOpacity={0.3} /><XAxis dataKey="key" fontSize={11} /><YAxis fontSize={12} /><Tooltip /><Legend />
        <Bar dataKey="Prévu" fill="#94a3b8" radius={[4, 4, 0, 0]} /><Bar dataKey="Effectif" fill="#2f6fd6" radius={[4, 4, 0, 0]} /><Bar dataKey="Pauses" fill="#f59e0b" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></div></Card>
      <Card><Table cols={cols} rows={data || []} /></Card>
    </div>
  );
}
