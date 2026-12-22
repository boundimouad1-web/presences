import { ReactNode, useMemo, useState } from "react";
import { Search, X } from "lucide-react";
import { STATUS } from "./utils";

const TONES: Record<string, string> = {
  emerald: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300",
  amber: "bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300",
  rose: "bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-300",
  sky: "bg-sky-50 text-sky-700 dark:bg-sky-950 dark:text-sky-300",
  indigo: "bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300",
  slate: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
};
export const Badge = ({ tone = "slate", children }: { tone?: string; children: ReactNode }) => (
  <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${TONES[tone]}`}>{children}</span>
);
export const StatusBadge = ({ s }: { s: string }) => <Badge tone={(STATUS[s] || ["", "slate"])[1]}>{(STATUS[s] || [s])[0]}</Badge>;

export const Card = ({ title, action, children, className = "" }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) => (
  <section className={`card ${className}`}>
    {(title || action) && (
      <header className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 dark:border-slate-800">
        <h2 className="text-sm font-semibold">{title}</h2>{action}
      </header>
    )}
    {children}
  </section>
);

export const Stat = ({ label, value, icon: Icon, tone = "slate" }: { label: string; value: ReactNode; icon: any; tone?: string }) => (
  <div className="card flex items-center gap-3 p-4">
    <div className={`rounded-lg p-2.5 ${TONES[tone]}`}><Icon size={20} /></div>
    <div><div className="text-2xl font-semibold leading-none tabular-nums">{value}</div><div className="mt-1 text-xs text-slate-500 dark:text-slate-400">{label}</div></div>
  </div>
);

export function Modal({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/50 p-4" onMouseDown={onClose}>
      <div className="card my-8 w-full max-w-2xl p-5" onMouseDown={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between"><h3 className="font-semibold">{title}</h3>
          <button className="btn-ghost !p-1.5" onClick={onClose} aria-label="Fermer"><X size={16} /></button></div>
        {children}
      </div>
    </div>
  );
}

export const Field = ({ label, children, className = "" }: { label: string; children: ReactNode; className?: string }) => (
  <label className={`block ${className}`}><span className="label">{label}</span>{children}</label>
);

export type Col<T> = { key: string; label: string; render?: (r: T) => ReactNode; text?: (r: T) => string };

export function Table<T extends Record<string, any>>({ cols, rows, searchable = true, pageSize = 15, empty = "Aucune donnée pour le moment." }:
  { cols: Col<T>[]; rows: T[]; searchable?: boolean; pageSize?: number; empty?: string }) {
  const [q, setQ] = useState(""); const [page, setPage] = useState(0);
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return rows;
    return rows.filter((r) => cols.some((c) => (c.text ? c.text(r) : String(r[c.key] ?? "")).toLowerCase().includes(s)));
  }, [rows, q]);
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const cur = Math.min(page, pages - 1);
  return (
    <div>
      {searchable && (
        <div className="relative px-4 py-3">
          <Search size={15} className="absolute left-7 top-1/2 -translate-y-1/2 text-slate-400" />
          <input className="input max-w-xs !pl-8" placeholder="Rechercher…" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} />
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead className="bg-slate-50 dark:bg-slate-800/50"><tr>{cols.map((c) => <th key={c.key} className="th">{c.label}</th>)}</tr></thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {filtered.slice(cur * pageSize, (cur + 1) * pageSize).map((r, i) => (
              <tr key={r.id ?? r.user_id ?? i} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                {cols.map((c) => <td key={c.key} className="td">{c.render ? c.render(r) : String(r[c.key] ?? "--")}</td>)}
              </tr>
            ))}
            {!filtered.length && <tr><td colSpan={cols.length} className="px-4 py-10 text-center text-sm text-slate-500">{empty}</td></tr>}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <div className="flex items-center justify-between px-4 py-3 text-xs text-slate-500">
          <span>{filtered.length} résultats</span>
          <div className="flex items-center gap-2">
            <button className="btn-ghost !py-1" disabled={cur === 0} onClick={() => setPage(cur - 1)}>Précédent</button>
            <span>Page {cur + 1} / {pages}</span>
            <button className="btn-ghost !py-1" disabled={cur >= pages - 1} onClick={() => setPage(cur + 1)}>Suivant</button>
          </div>
        </div>
      )}
    </div>
  );
}

export const ErrorNote = ({ msg }: { msg: string }) => msg ? <div className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-950 dark:text-rose-300">{msg}</div> : null;
export const Loading = () => <div className="p-10 text-center text-sm text-slate-500">Chargement…</div>;
export const PageTitle = ({ title, sub, action }: { title: string; sub?: string; action?: ReactNode }) => (
  <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
    <div><h1 className="text-xl font-semibold">{title}</h1>{sub && <p className="text-sm text-slate-500">{sub}</p>}</div>{action}
  </div>
);
