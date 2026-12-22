import { useState } from "react";
import { ChevronLeft, ChevronRight, Trash2 } from "lucide-react";
import { api } from "../api";
import { useAuth } from "../auth";
import { useApi, useLive } from "../live";
import { Card, Field, PageTitle, Badge } from "../ui";
import { DAYS, fmtDay, fmtHM, fmtTime } from "../utils";

const CELL: Record<string, string> = {
  present: "bg-emerald-50 dark:bg-emerald-950/50", absent: "bg-rose-50 dark:bg-rose-950/50", leave: "bg-sky-50 dark:bg-sky-950/50",
  holiday: "bg-indigo-50 dark:bg-indigo-950/50", off: "bg-slate-100 dark:bg-slate-800/60", none: "", future: "",
};
const LABEL: Record<string, string> = { present: "Présent", absent: "Absent", leave: "Congé", holiday: "Férié", off: "Repos", none: "", future: "" };

export default function CalendarPage() {
  const { user } = useAuth(); const { toast } = useLive();
  const staff = user!.role !== "agent", admin = user!.role === "admin";
  const [m, setM] = useState(() => { const d = new Date(); return { y: d.getFullYear(), m: d.getMonth() + 1 }; });
  const [uid, setUid] = useState("");
  const month = `${m.y}-${String(m.m).padStart(2, "0")}`;
  const cal = useApi<any>("/calendar", { month, user_id: uid });
  const agents = useApi<any[]>(staff ? "/users" : null, undefined, false);
  const hols = useApi<any[]>("/holidays"); const leaves = useApi<any[]>("/leaves");
  const [hd, setHd] = useState(""); const [hl, setHl] = useState(""); const [lu, setLu] = useState(""); const [ls, setLs] = useState(""); const [le, setLe] = useState(""); const [lr, setLr] = useState("");
  const run = async (fn: () => Promise<any>, after?: () => void) => { try { await fn(); hols.reload(); leaves.reload(); cal.reload(); after?.(); } catch (e: any) { toast("error", e.message); } };
  const nav = (d: number) => { const t = new Date(m.y, m.m - 1 + d, 1); setM({ y: t.getFullYear(), m: t.getMonth() + 1 }); };
  const days = cal.data?.days || []; const lead = days.length ? (new Date(days[0].day + "T00:00:00").getDay() + 6) % 7 : 0;
  const single = !!cal.data && cal.data.agents === 1;
  return (
    <div className="space-y-5">
      <PageTitle title="Calendrier des présences" sub={single ? "Vue individuelle" : "Vue d'ensemble de vos agents"} />
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex items-center gap-2"><button className="btn-ghost !p-2" onClick={() => nav(-1)}><ChevronLeft size={16} /></button>
            <div className="w-40 text-center font-semibold capitalize">{new Date(m.y, m.m - 1, 1).toLocaleDateString("fr-FR", { month: "long", year: "numeric" })}</div>
            <button className="btn-ghost !p-2" onClick={() => nav(1)}><ChevronRight size={16} /></button></div>
          {staff && <select className="input max-w-xs" value={uid} onChange={(e) => setUid(e.target.value)}><option value="">Tous les agents</option>{(agents.data || []).filter((a) => a.role === "agent").map((a) => <option key={a.id} value={a.id}>{a.last_name} {a.first_name}</option>)}</select>}
        </div>
        <div className="grid grid-cols-7 gap-px overflow-x-auto bg-slate-200 text-xs dark:bg-slate-800">
          {DAYS.map((d) => <div key={d} className="bg-slate-50 px-2 py-1.5 text-center font-medium dark:bg-slate-900">{d}</div>)}
          {Array.from({ length: lead }).map((_, i) => <div key={"e" + i} className="bg-white dark:bg-slate-950" />)}
          {days.map((d: any) => {
            const st = d.holiday ? "holiday" : d.single?.status; const c = d.counts;
            return (
              <div key={d.day} className={`min-h-[84px] min-w-[70px] bg-white p-1.5 dark:bg-slate-950 ${single ? CELL[st] || "" : ""}`}>
                <div className="font-semibold">{+d.day.slice(8)}</div>
                {d.holiday && <div className="text-indigo-600">{d.holiday}</div>}
                {single ? <div>{LABEL[st]}{d.single.check_in && <div className="text-slate-500">{fmtTime(d.single.check_in).slice(0, 5)}–{d.single.check_out ? fmtTime(d.single.check_out).slice(0, 5) : "…"}</div>}
                  {d.single.late_min > 0 && <div className="text-rose-600">retard {d.single.late_min} min</div>}{d.single.effective_s > 0 && <div className="text-slate-500">{fmtHM(d.single.effective_s)}</div>}</div>
                  : !d.holiday && <div className="space-y-0.5">{c.present > 0 && <div className="text-emerald-700 dark:text-emerald-400">{c.present} présent(s)</div>}{c.absent > 0 && <div className="text-rose-600">{c.absent} absent(s)</div>}{c.leave > 0 && <div className="text-sky-600">{c.leave} congé(s)</div>}</div>}
              </div>
            );
          })}
        </div>
      </Card>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Jours fériés">
          {admin && <div className="grid gap-2 p-4 sm:grid-cols-[150px_1fr_auto]"><input type="date" className="input" value={hd} onChange={(e) => setHd(e.target.value)} /><input className="input" placeholder="Libellé" value={hl} onChange={(e) => setHl(e.target.value)} />
            <button className="btn-primary" onClick={() => run(() => api("/holidays", { method: "POST", body: { day: hd, label: hl } }), () => { setHd(""); setHl(""); })}>Ajouter</button></div>}
          <div className="max-h-64 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">{(hols.data || []).map((h) => <div key={h.id} className="flex items-center justify-between px-4 py-2 text-sm"><span>{fmtDay(h.day)} · {h.label}</span>
            {admin && <button className="text-rose-600" onClick={() => run(() => api(`/holidays/${h.id}`, { method: "DELETE" }))}><Trash2 size={14} /></button>}</div>)}
            {!hols.data?.length && <div className="p-6 text-center text-sm text-slate-500">Aucun jour férié enregistré.</div>}</div>
        </Card>
        <Card title="Congés">
          {admin && <div className="grid gap-2 p-4 sm:grid-cols-2"><Field label="Agent" className="sm:col-span-2"><select className="input" value={lu} onChange={(e) => setLu(e.target.value)}><option value="">Choisir…</option>{(agents.data || []).filter((a) => a.role === "agent").map((a) => <option key={a.id} value={a.id}>{a.last_name} {a.first_name}</option>)}</select></Field>
            <Field label="Du"><input type="date" className="input" value={ls} onChange={(e) => setLs(e.target.value)} /></Field><Field label="Au"><input type="date" className="input" value={le} onChange={(e) => setLe(e.target.value)} /></Field>
            <input className="input" placeholder="Motif (facultatif)" value={lr} onChange={(e) => setLr(e.target.value)} />
            <button className="btn-primary" onClick={() => run(() => api("/leaves", { method: "POST", body: { user_id: +lu, start_day: ls, end_day: le, reason: lr } }), () => setLr(""))}>Enregistrer le congé</button></div>}
          <div className="max-h-64 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">{(leaves.data || []).map((l) => <div key={l.id} className="flex items-center justify-between px-4 py-2 text-sm"><span>{l.name} · {fmtDay(l.start_day)} → {fmtDay(l.end_day)} {l.reason && <Badge>{l.reason}</Badge>}</span>
            {admin && <button className="text-rose-600" onClick={() => run(() => api(`/leaves/${l.id}`, { method: "DELETE" }))}><Trash2 size={14} /></button>}</div>)}
            {!leaves.data?.length && <div className="p-6 text-center text-sm text-slate-500">Aucun congé enregistré.</div>}</div>
        </Card>
      </div>
    </div>
  );
}
