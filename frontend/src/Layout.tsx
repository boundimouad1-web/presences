import { ReactNode, useEffect, useState } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { Bell, CalendarDays, Coffee, FileSpreadsheet, History, LayoutDashboard, LogOut, Menu, Moon, ScrollText, Settings, Sun, BarChart3, Users, Wifi, WifiOff, X } from "lucide-react";
import { useAuth } from "./auth";
import { useApi, useLive } from "./live";
import { ROLES, fmtDateTime } from "./utils";
import { api } from "./api";

const NAV = [
  { to: "/", label: "Tableau de bord", icon: LayoutDashboard, roles: ["admin", "manager"] },
  { to: "/", label: "Mon espace", icon: Coffee, roles: ["agent"] },
  { to: "/breaks", label: "Demandes de pause", icon: Coffee, roles: ["admin", "manager"] },
  { to: "/agents", label: "Agents et équipes", icon: Users, roles: ["admin", "manager"] },
  { to: "/history", label: "Historique", icon: History, roles: ["admin", "manager", "agent"] },
  { to: "/stats", label: "Statistiques", icon: BarChart3, roles: ["admin", "manager"] },
  { to: "/calendar", label: "Calendrier", icon: CalendarDays, roles: ["admin", "manager", "agent"] },
  { to: "/reports", label: "Rapports Excel", icon: FileSpreadsheet, roles: ["admin"] },
  { to: "/logs", label: "Journaux", icon: ScrollText, roles: ["admin"] },
  { to: "/settings", label: "Paramètres", icon: Settings, roles: ["admin", "manager", "agent"] },
];

export default function Layout({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const { connected, toasts, dismiss } = useLive();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const [bell, setBell] = useState(false);
  const [dark, setDark] = useState(document.documentElement.classList.contains("dark"));
  const notifs = useApi<any>("/notifications");
  useEffect(() => { document.documentElement.classList.toggle("dark", dark); localStorage.setItem("theme", dark ? "dark" : "light"); }, [dark]);
  if (!user) return null;
  const unread = notifs.data?.unread ?? 0;
  const markRead = async () => { setBell(!bell); if (!bell && unread) { await api("/notifications/read-all", { method: "POST" }); setTimeout(notifs.reload, 1500); } };

  const sidebar = (
    <nav className="flex h-full flex-col bg-brand-900 text-slate-200">
      <div className="px-5 py-5 text-lg font-semibold text-white">Présences</div>
      <div className="flex-1 space-y-1 overflow-y-auto px-3">
        {NAV.filter((n) => n.roles.includes(user.role)).map((n) => (
          <NavLink key={n.to + n.label} to={n.to} end={n.to === "/"} onClick={() => setOpen(false)}
            className={({ isActive }) => `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm ${isActive ? "bg-white/15 text-white" : "hover:bg-white/10"}`}>
            <n.icon size={18} />{n.label}
          </NavLink>
        ))}
      </div>
      <div className="border-t border-white/10 p-4 text-xs">
        <div className="font-medium text-white">{user.first_name} {user.last_name}</div>
        <div className="text-slate-400">{ROLES[user.role]}</div>
      </div>
    </nav>
  );

  return (
    <div className="min-h-screen lg:pl-64">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 lg:block">{sidebar}</aside>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden"><div className="absolute inset-0 bg-slate-900/50" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-64">{sidebar}</aside></div>
      )}
      <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-slate-200 bg-white/90 px-4 py-3 backdrop-blur dark:border-slate-800 dark:bg-slate-900/90">
        <button className="btn-ghost !p-2 lg:hidden" onClick={() => setOpen(true)} aria-label="Menu"><Menu size={18} /></button>
        <div className="flex-1" />
        <span title={connected ? "Temps réel actif" : "Reconnexion…"} className={connected ? "text-emerald-600" : "text-rose-500"}>
          {connected ? <Wifi size={18} /> : <WifiOff size={18} />}</span>
        <button className="btn-ghost !p-2" onClick={() => setDark(!dark)} aria-label="Changer de thème">{dark ? <Sun size={18} /> : <Moon size={18} />}</button>
        <div className="relative">
          <button className="btn-ghost relative !p-2" onClick={markRead} aria-label="Notifications"><Bell size={18} />
            {unread > 0 && <span className="absolute -right-1 -top-1 rounded-full bg-rose-600 px-1.5 text-[10px] font-semibold text-white">{unread}</span>}</button>
          {bell && (
            <div className="card absolute right-0 mt-2 max-h-96 w-80 overflow-y-auto shadow-lg">
              <div className="border-b border-slate-100 px-4 py-2.5 text-sm font-semibold dark:border-slate-800">Notifications</div>
              {(notifs.data?.items || []).map((n: any) => (
                <div key={n.id} className="border-b border-slate-100 px-4 py-2.5 text-sm last:border-0 dark:border-slate-800">
                  <div>{n.message}</div><div className="text-xs text-slate-500">{fmtDateTime(n.created_at)}</div></div>
              ))}
              {!notifs.data?.items?.length && <div className="p-6 text-center text-sm text-slate-500">Aucune notification.</div>}
            </div>
          )}
        </div>
        <button className="btn-ghost" onClick={async () => { await logout(); nav("/"); }}><LogOut size={16} /><span className="hidden sm:inline">Déconnexion</span></button>
      </header>
      <main className="mx-auto max-w-7xl p-4 md:p-6">{children}</main>
      <div className="fixed bottom-4 right-4 z-50 space-y-2">
        {toasts.map((t) => (
          <div key={t.id} className="card flex w-80 items-start gap-3 border-l-4 !border-l-brand-500 p-3 text-sm shadow-lg">
            <Bell size={16} className="mt-0.5 shrink-0 text-brand-500" /><span className="flex-1">{t.message}</span>
            <button onClick={() => dismiss(t.id)} aria-label="Fermer"><X size={14} /></button>
          </div>
        ))}
      </div>
    </div>
  );
}
