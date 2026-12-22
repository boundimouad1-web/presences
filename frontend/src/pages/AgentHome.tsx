import { useState } from "react";
import { Coffee, LogIn, LogOut, Timer } from "lucide-react";
import { api } from "../api";
import { useApi, useLive, useServerNow } from "../live";
import { Badge, Card, ErrorNote, Loading, PageTitle, StatusBadge } from "../ui";
import { fmtDay, fmtHM, fmtMS, fmtTime } from "../utils";

export default function AgentHome() {
  const { data, setData } = useApi<any>("/attendance/me");
  const { toast } = useLive();
  const now = useServerNow(data?.server_now);
  const [busy, setBusy] = useState(false);
  if (!data) return <Loading />;
  const att = data.attendance;
  const act = async (path: string, body?: unknown) => {
    setBusy(true);
    try { setData(await api(path, { method: "POST", body })); } catch (e: any) { toast("error", e.message); } finally { setBusy(false); }
  };
  const active = data.items.find((i: any) => i.state === "started");
  const doneS = data.items.reduce((s: number, i: any) => s + (i.state === "completed" ? i.request.duration_seconds || 0 : 0), 0);
  const liveBreak = active ? (now - Date.parse(active.request.started_at)) / 1000 : 0;
  const present = att ? ((att.check_out ? Date.parse(att.check_out) : now) - Date.parse(att.check_in)) / 1000 : 0;
  const pauses = doneS + liveBreak;

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <PageTitle title={`Bonjour ${data.user.first_name}`} sub={`${fmtDay(data.day)} · service ${data.user.shift_start} – ${data.user.shift_end}`} />
      {data.holiday && <Badge tone="sky">Jour férié : {data.holiday}</Badge>}
      {data.on_leave && <Badge tone="sky">Vous êtes en congé aujourd'hui</Badge>}

      {active && (() => {
        const allowed = active.allowed_minutes * 60, over = liveBreak > allowed;
        return (
          <div className={`card p-6 text-center ${over ? "!border-rose-400" : "!border-amber-300"}`}>
            <div className="text-sm text-slate-500">{active.label} en cours</div>
            <div className={`my-2 text-6xl font-semibold tabular-nums ${over ? "text-rose-600" : "text-amber-600"}`}>{fmtMS(liveBreak)}</div>
            <div className="mb-4 text-sm">{over ? `Durée dépassée de ${fmtMS(liveBreak - allowed)}` : `Il vous reste ${fmtMS(allowed - liveBreak)} sur ${active.allowed_minutes} min`}</div>
            <div className="mx-auto mb-5 h-2 max-w-sm overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
              <div className={`h-full ${over ? "bg-rose-500" : "bg-amber-500"}`} style={{ width: `${Math.min(100, (liveBreak / allowed) * 100)}%` }} /></div>
            <button className="btn-ok !px-8 !py-3 text-base" disabled={busy} onClick={() => act(`/breaks/${active.request.id}/end`)}>Je suis de retour</button>
          </div>
        );
      })()}

      <Card title="Mon pointage">
        <div className="grid grid-cols-2 gap-4 p-4 sm:grid-cols-4">
          {[["Arrivée", att ? fmtTime(att.check_in) : "--"], ["Départ", att?.check_out ? fmtTime(att.check_out) : "--"],
            ["Temps de présence", att ? fmtHM(present) : "--"], ["Pauses", att ? fmtHM(pauses) : "--"],
            ["Travail effectif", att ? fmtHM(Math.max(0, present - pauses)) : "--"], ["Retard", att ? `${att.late_min} min` : "--"],
            ["Heures sup.", att ? `${att.overtime_min} min` : "--"], ["Fin prévue dans", att && !att.check_out ? fmtHM(Math.max(0, att.remaining_s - (now - Date.parse(data.server_now)) / 1000)) : "--"]]
            .map(([l, v]) => <div key={l}><div className="text-xs text-slate-500">{l}</div><div className="text-lg font-semibold tabular-nums">{v}</div></div>)}
        </div>
        <div className="flex gap-3 border-t border-slate-100 p-4 dark:border-slate-800">
          <button className="btn-primary" disabled={busy || !!att} onClick={() => act("/attendance/check-in")}><LogIn size={16} />Pointer mon arrivée</button>
          <button className="btn-ghost" disabled={busy || !att || !!att.check_out || !!active} onClick={() => confirm("Pointer votre départ ?") && act("/attendance/check-out")}>
            <LogOut size={16} />Pointer mon départ</button>
        </div>
      </Card>

      <Card title="Mes pauses">
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {data.items.map((i: any) => (
            <div key={i.kind} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div>
                <div className="flex items-center gap-2 font-medium"><Coffee size={16} />{i.label}<span className="text-xs font-normal text-slate-500">{i.allowed_minutes} min · {i.window_start}–{i.window_end}</span></div>
                <div className="mt-1 text-xs text-slate-500">
                  {i.state === "available" && (i.last_status === "rejected" ? "Votre dernière demande a été refusée. " : "") + (i.locked_reason || "Disponible.")}
                  {i.state === "pending" && "Demande envoyée, en attente de validation."}
                  {i.state === "approved" && "Demande acceptée : vous pouvez commencer votre pause."}
                  {i.state === "started" && `Commencée à ${fmtTime(i.request.started_at)}`}
                  {i.state === "completed" && `${fmtTime(i.request.started_at)} → ${fmtTime(i.request.ended_at)} · ${fmtHM(i.request.duration_seconds)}${i.request.exceeded ? " (durée dépassée)" : ""}`}
                </div>
              </div>
              <div className="flex items-center gap-2">
                {i.state !== "available" && <StatusBadge s={i.state} />}
                {i.state === "available" && <button className="btn-primary" disabled={busy || !!i.locked_reason} onClick={() => act("/breaks/request", { kind: i.kind })}>Demander une pause</button>}
                {i.state === "pending" && <button className="btn-ghost" disabled={busy} onClick={() => act(`/breaks/${i.request.id}/cancel`)}>Annuler</button>}
                {i.state === "approved" && <><button className="btn-amber" disabled={busy} onClick={() => act(`/breaks/${i.request.id}/start`)}><Timer size={16} />Commencer ma pause</button>
                  <button className="btn-ghost" disabled={busy} onClick={() => act(`/breaks/${i.request.id}/cancel`)}>Annuler</button></>}
              </div>
            </div>
          ))}
        </div>
      </Card>
      {!att && <ErrorNote msg="Pointez votre arrivée pour pouvoir demander vos pauses." />}
    </div>
  );
}
