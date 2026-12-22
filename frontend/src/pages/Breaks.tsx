import { useState } from "react";
import { Check, X } from "lucide-react";
import { api } from "../api";
import { useApi, useLive } from "../live";
import { Card, Field, PageTitle, StatusBadge, Table, Col } from "../ui";
import { fmtDay, fmtHM, fmtTime, isoDay, STATUS } from "../utils";

export default function Breaks() {
  const [start, setStart] = useState(isoDay()); const [end, setEnd] = useState(isoDay()); const [status, setStatus] = useState("");
  const { data, reload } = useApi<any[]>("/breaks", { start, end, status });
  const { toast } = useLive();
  const decide = async (id: number, accept: boolean) => {
    try { await api(`/breaks/${id}/decide`, { method: "POST", body: { accept } }); reload(); } catch (e: any) { toast("error", e.message); }
  };
  const cols: Col<any>[] = [
    { key: "day", label: "Date", render: (r) => fmtDay(r.day) },
    { key: "name", label: "Agent", render: (r) => <div><div className="font-medium">{r.name}</div><div className="text-xs text-slate-500">{r.team}</div></div>, text: (r) => r.name + r.team },
    { key: "label", label: "Pause" },
    { key: "status", label: "Statut", render: (r) => <StatusBadge s={r.status} />, text: (r) => STATUS[r.status][0] },
    { key: "requested_at", label: "Demandée", render: (r) => fmtTime(r.requested_at), text: () => "" },
    { key: "decided_by", label: "Décision", render: (r) => r.decided_at ? `${fmtTime(r.decided_at)} (${r.decided_by})` : "--", text: (r) => r.decided_by || "" },
    { key: "started_at", label: "Départ en pause", render: (r) => fmtTime(r.started_at), text: () => "" },
    { key: "ended_at", label: "Retour", render: (r) => fmtTime(r.ended_at), text: () => "" },
    { key: "seconds", label: "Durée / autorisée", render: (r) => r.started_at ? <span className={r.exceeded ? "font-medium text-rose-600" : ""}>{fmtHM(r.seconds)} / {r.allowed_minutes} min{r.exceeded ? " ⚠" : ""}</span> : "--", text: () => "" },
    { key: "act", label: "Action", render: (r) => r.can_decide ? <div className="flex gap-1.5"><button className="btn-ok !px-2 !py-1" onClick={() => decide(r.id, true)}><Check size={14} />Accepter</button>
      <button className="btn-danger !px-2 !py-1" onClick={() => decide(r.id, false)}><X size={14} />Refuser</button></div> : "", text: () => "" },
  ];
  return (
    <div className="space-y-5">
      <PageTitle title="Demandes de pause" sub="Suivi complet des demandes, des départs en pause et des retours." />
      <Card>
        <div className="grid gap-3 p-4 sm:grid-cols-4">
          <Field label="Du"><input type="date" className="input" value={start} onChange={(e) => setStart(e.target.value)} /></Field>
          <Field label="Au"><input type="date" className="input" value={end} onChange={(e) => setEnd(e.target.value)} /></Field>
          <Field label="Statut"><select className="input" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Tous</option>
            {["pending", "approved", "rejected", "started", "completed", "cancelled"].map((s) => <option key={s} value={s}>{STATUS[s][0]}</option>)}</select></Field>
        </div>
        <Table cols={cols} rows={data || []} />
      </Card>
    </div>
  );
}
