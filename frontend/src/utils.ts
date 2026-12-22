const pad = (n: number) => String(n).padStart(2, "0");
export const fmtTime = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "--";
export const fmtDateTime = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "--";
export const fmtHM = (s?: number | null) => (s == null ? "--" : `${pad(Math.floor(s / 3600))}h${pad(Math.floor((s % 3600) / 60))}`);
export const fmtMS = (s: number) => {
  s = Math.max(0, Math.floor(s));
  return s >= 3600 ? `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}` : `${pad(Math.floor(s / 60))}:${pad(s % 60)}`;
};
export const fmtDay = (d: string) => new Date(d + "T00:00:00").toLocaleDateString("fr-FR", { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric" });
export const isoDay = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const addDays = (iso: string, n: number) => { const d = new Date(iso + "T00:00:00"); d.setDate(d.getDate() + n); return isoDay(d); };
export const monthStart = () => isoDay(new Date(new Date().getFullYear(), new Date().getMonth(), 1));

export const STATUS: Record<string, [string, string]> = {
  present: ["Présent", "emerald"], on_break: ["En pause", "amber"], overrun: ["Pause dépassée", "rose"], done: ["Journée terminée", "slate"],
  absent: ["Absent", "rose"], leave: ["En congé", "sky"], off: ["Repos", "slate"], expected: ["Attendu", "indigo"],
  pending: ["En attente", "amber"], approved: ["Acceptée", "emerald"], rejected: ["Refusée", "rose"], started: ["En cours", "amber"],
  completed: ["Terminée", "emerald"], cancelled: ["Annulée", "slate"],
};
export const ROLES: Record<string, string> = { admin: "Administrateur", manager: "Responsable", agent: "Agent" };
export const DAYS = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];
export const ACTIONS: Record<string, string> = {
  login: "Connexion", logout: "Déconnexion", login_failed: "Connexion échouée", check_in: "Pointage d'arrivée", check_out: "Pointage de départ",
  break_request: "Demande de pause", break_approved: "Pause acceptée", break_rejected: "Pause refusée", break_start: "Début de pause",
  break_end: "Retour de pause", break_overrun: "Dépassement de pause", break_cancel: "Demande annulée", late_alert: "Alerte de retard",
  attendance_corrected: "Pointage corrigé", password_changed: "Mot de passe modifié",
};
