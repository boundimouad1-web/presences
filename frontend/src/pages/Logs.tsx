import { useState } from "react";
import { useApi } from "../live";
import { Card, Field, PageTitle, Table, Col } from "../ui";
import { ACTIONS, fmtDateTime } from "../utils";

export default function Logs() {
  const [tab, setTab] = useState<"activity" | "audit">("activity");
  const [action, setAction] = useState(""); const [start, setStart] = useState(""); const [end, setEnd] = useState("");
  const act = useApi<any[]>(tab === "activity" ? "/logs" : null, { action, start, end });
  const aud = useApi<any[]>(tab === "audit" ? "/audit" : null);
  const colsA: Col<any>[] = [
    { key: "created_at", label: "Date et heure exactes", render: (r) => fmtDateTime(r.created_at), text: (r) => fmtDateTime(r.created_at) },
    { key: "user_name", label: "Utilisateur", render: (r) => r.user_name || "--" },
    { key: "action", label: "Action", render: (r) => ACTIONS[r.action] || r.action, text: (r) => ACTIONS[r.action] || r.action },
    { key: "detail", label: "Détail", render: (r) => <span className="whitespace-normal">{r.detail}</span> },
  ];
  const colsB: Col<any>[] = [
    { key: "created_at", label: "Date et heure exactes", render: (r) => fmtDateTime(r.created_at), text: (r) => fmtDateTime(r.created_at) },
    { key: "actor_name", label: "Administrateur" }, { key: "action", label: "Action" }, { key: "target", label: "Cible" },
    { key: "detail", label: "Détail", render: (r) => <span className="whitespace-normal">{r.detail}</span> },
  ];
  return (
    <div className="space-y-5">
      <PageTitle title="Journaux" sub="Historique complet des actions et journal d'audit des opérations d'administration." />
      <div className="flex gap-2">{(["activity", "audit"] as const).map((t) => <button key={t} className={tab === t ? "btn-primary" : "btn-ghost"} onClick={() => setTab(t)}>{t === "activity" ? "Historique des actions" : "Journal d'audit"}</button>)}</div>
      <Card>
        {tab === "activity" && <div className="grid gap-3 p-4 sm:grid-cols-3"><Field label="Action"><select className="input" value={action} onChange={(e) => setAction(e.target.value)}><option value="">Toutes</option>{Object.entries(ACTIONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
          <Field label="Du"><input type="date" className="input" value={start} onChange={(e) => setStart(e.target.value)} /></Field><Field label="Au"><input type="date" className="input" value={end} onChange={(e) => setEnd(e.target.value)} /></Field></div>}
        {tab === "activity" ? <Table cols={colsA} rows={act.data || []} pageSize={20} /> : <Table cols={colsB} rows={aud.data || []} pageSize={20} />}
      </Card>
    </div>
  );
}
