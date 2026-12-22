import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Check, Coffee, Hourglass, TimerOff, UserCheck, UserX, Users, X, Flag } from "lucide-react";
import { api } from "../api";
import { useApi, useLive, useServerNow } from "../live";
import { Card, Loading, PageTitle, Stat, StatusBadge, Table, Col } from "../ui";
import { STATUS, fmtHM, fmtMS, fmtTime, fmtDay } from "../utils";

const COLORS: Record<string, string> = { emerald: "#10b981", amber: "#f59e0b", rose: "#f43f5e", sky: "#0ea5e9", indigo: "#6366f1", slate: "#94a3b8" };

export default function Dashboard() {
  const { data, reload } = useApi<any>("/dashboard");
  const { toast } = useLive();
  const now = useServerNow(data?.server_now);
  if (!data) return <Loading />;
  const k = data.kpis;
  const decide = async (id: number, accept: boolean) => {
    try { await api(`/breaks/${id}/decide`, { method: "POST", body: { accept } }); reload(); } catch (e: any) { toast("error", e.message); }
  };
  const cols: Col<any>[] = [
    { key: "name", label: "Agent", render: (r) => <div><div className="font-medium">{r.name}</div><div className="text-xs text-slate-500">{r.team}</div></div>, text: (r) => r.name + r.team },
    { key: "check_in", label: "Arrivée", render: (r) => fmtTime(r.check_in), text: (r) => fmtTime(r.check_in) },
    { key: "check_out", label: "Départ", render: (r) => fmtTime(r.check_out), text: (r) => fmtTime(r.check_out) },
    { key: "present_s", label: "Présence", render: (r) => fmtHM(r.present_s), text: () => "" },
    { key: "break_s", label: "Pause totale", render: (r) => fmtHM(r.break_s), text: () => "" },
    { key: "effective_s", label: "Temps travaillé", render: (r) => fmtHM(r.effective_s), text: () => "" },
    { key: "remaining_s", label: "Temps restant", render: (r) => fmtHM(r.remaining_s), text: () => "" },
    { key: "status", label: "Statut", render: (r) => <div className="flex items-center gap-2"><StatusBadge s={r.status} />{r.late_min > 0 && <span className="text-xs text-rose-600">retard {r.late_min} min</span>}{r.current_break && <span className="text-xs text-slate-500">{r.current_break}</span>}</div>, text: (r) => STATUS[r.status][0] },
  ];
  const split = data.split.map((s: any) => ({ name: STATUS[s.status][0], value: s.value, color: COLORS[STATUS[s.status][1]] }));
  return (
    <div className="space-y-5">
      <PageTitle title="Tableau de bord" sub={`${fmtDay(data.day)}${data.holiday ? " · Jour férié : " + data.holiday : ""} · données en temps réel`} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
        <Stat label="Agents" value={k.total} icon={Users} />
        <Stat label="Présents" value={k.present} icon={UserCheck} tone="emerald" />
        <Stat label="Absents" value={k.absent} icon={UserX} tone="rose" />
        <Stat label="En pause" value={k.on_break} icon={Coffee} tone="amber" />
        <Stat label="Demandes en attente" value={k.pending} icon={Hourglass} tone="indigo" />
        <Stat label="Pauses dépassées" value={k.overruns} icon={TimerOff} tone="rose" />
        <Stat label="Journées terminées" value={k.done} icon={Flag} />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title={`Demandes de pause en attente (${data.pending.length})`}>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {data.pending.map((p: any) => (
              <div key={p.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <div><div className="font-medium">{p.name}</div><div className="text-xs text-slate-500">{p.label} · demandée à {fmtTime(p.requested_at)}</div></div>
                {p.can_decide ? <div className="flex gap-2"><button className="btn-ok !px-2.5" onClick={() => decide(p.id, true)}><Check size={16} />Accepter</button>
                  <button className="btn-danger !px-2.5" onClick={() => decide(p.id, false)}><X size={16} />Refuser</button></div> : <span className="text-xs text-slate-500">Lecture seule</span>}
              </div>
            ))}
            {!data.pending.length && <div className="p-8 text-center text-sm text-slate-500">Aucune demande en attente.</div>}
          </div>
        </Card>
        <Card title={`Agents actuellement en pause (${data.active.length})`}>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {data.active.map((a: any) => {
              const el = (now - Date.parse(a.started_at)) / 1000, al = a.allowed_minutes * 60;
              return (
                <div key={a.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div><div className="font-medium">{a.name}</div><div className="text-xs text-slate-500">{a.label} · parti à {fmtTime(a.started_at)} · {a.allowed_minutes} min autorisées</div></div>
                  <div className="text-right"><div className={`text-xl font-semibold tabular-nums ${el > al ? "text-rose-600" : ""}`}>{fmtMS(el)}</div>
                    <div className={`text-xs ${el > al ? "text-rose-600" : "text-slate-500"}`}>{el > al ? `+${fmtMS(el - al)} de dépassement` : `reste ${fmtMS(al - el)}`}</div></div>
                </div>
              );
            })}
            {!data.active.length && <div className="p-8 text-center text-sm text-slate-500">Personne n'est en pause.</div>}
          </div>
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <Card title="Activité des 7 derniers jours" className="lg:col-span-2">
          <div className="h-64 p-4"><ResponsiveContainer><BarChart data={data.week}><CartesianGrid strokeDasharray="3 3" strokeOpacity={0.3} />
            <XAxis dataKey="label" fontSize={12} /><YAxis allowDecimals={false} fontSize={12} /><Tooltip /><Legend />
            <Bar dataKey="presents" name="Présences" fill="#2f6fd6" radius={[4, 4, 0, 0]} /><Bar dataKey="retards" name="Retards" fill="#f59e0b" radius={[4, 4, 0, 0]} />
            <Bar dataKey="depassements" name="Dépassements de pause" fill="#f43f5e" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></div>
        </Card>
        <Card title="Répartition des statuts">
          <div className="h-64 p-4"><ResponsiveContainer><PieChart><Pie data={split} dataKey="value" nameKey="name" innerRadius={45} outerRadius={80}>
            {split.map((s: any) => <Cell key={s.name} fill={s.color} />)}</Pie><Tooltip /><Legend /></PieChart></ResponsiveContainer></div>
        </Card>
      </div>

      <Card title="Suivi des agents"><Table cols={cols} rows={data.rows} /></Card>
    </div>
  );
}
