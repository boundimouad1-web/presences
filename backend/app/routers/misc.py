from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import delete, func, select, update
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import current_user, roles
from ..models import (ActivityLog, AuditLog, BreakConfig, Holiday, Leave, Notification, Team, User)
from ..schemas import BreakCfgIn, HolidayIn, LeaveIn, TeamIn, hhmm
from .. import services as sv

router = APIRouter(prefix="/api", tags=["divers"])


# ---------- équipes ----------
@router.get("/teams")
def teams(u: User = Depends(roles("admin", "manager")), db: Session = Depends(get_db)):
    counts = dict(db.execute(select(User.team_id, func.count()).where(User.role == "agent").group_by(User.team_id)).all())
    return [{"id": t.id, "name": t.name, "agents": counts.get(t.id, 0)} for t in db.scalars(select(Team).order_by(Team.name))]


@router.post("/teams", status_code=201)
def create_team(d: TeamIn, a: User = Depends(roles("admin")), db: Session = Depends(get_db)):
    if db.scalar(select(Team.id).where(Team.name == d.name.strip())):
        raise HTTPException(409, "Cette équipe existe déjà.")
    t = Team(name=d.name.strip())
    db.add(t)
    sv.audit(db, a, "team_create", t.name)
    db.commit()
    return {"id": t.id, "name": t.name}


@router.put("/teams/{tid}")
def rename_team(tid: int, d: TeamIn, a: User = Depends(roles("admin")), db: Session = Depends(get_db)):
    t = db.get(Team, tid)
    if not t:
        raise HTTPException(404, "Équipe introuvable.")
    sv.audit(db, a, "team_update", t.name, f"→ {d.name}")
    t.name = d.name.strip()
    db.commit()
    return {"ok": True}


@router.delete("/teams/{tid}")
def delete_team(tid: int, a: User = Depends(roles("admin")), db: Session = Depends(get_db)):
    t = db.get(Team, tid)
    if not t:
        raise HTTPException(404, "Équipe introuvable.")
    db.execute(update(User).where(User.team_id == tid).values(team_id=None))
    sv.audit(db, a, "team_delete", t.name)
    db.delete(t)
    db.commit()
    return {"ok": True}


# ---------- configuration des pauses ----------
@router.get("/break-config")
def break_config(u: User = Depends(current_user), db: Session = Depends(get_db)):
    return [{"code": c.code, "label": c.label, "minutes": c.minutes, "window_start": hhmm(c.window_start),
             "window_end": hhmm(c.window_end)} for c in sv.configs(db)]


@router.put("/break-config/{code}")
def update_break_config(code: str, d: BreakCfgIn, a: User = Depends(roles("admin")), db: Session = Depends(get_db)):
    c = db.get(BreakConfig, code)
    if not c:
        raise HTTPException(404, "Pause introuvable.")
    if d.window_start >= d.window_end:
        raise HTTPException(400, "L'heure de début de la période doit précéder l'heure de fin.")
    sv.audit(db, a, "break_config_update", c.label,
             f"{c.minutes} min {hhmm(c.window_start)}-{hhmm(c.window_end)} → {d.minutes} min {hhmm(d.window_start)}-{hhmm(d.window_end)}")
    c.label, c.minutes, c.window_start, c.window_end = d.label, d.minutes, d.window_start, d.window_end
    db.commit()
    return {"ok": True}


# ---------- jours fériés et congés ----------
@router.get("/holidays")
def holidays(u: User = Depends(current_user), db: Session = Depends(get_db)):
    return [{"id": h.id, "day": h.day, "label": h.label} for h in db.scalars(select(Holiday).order_by(Holiday.day))]


@router.post("/holidays", status_code=201)
def add_holiday(d: HolidayIn, a: User = Depends(roles("admin")), db: Session = Depends(get_db)):
    if db.scalar(select(Holiday.id).where(Holiday.day == d.day)):
        raise HTTPException(409, "Ce jour férié existe déjà.")
    db.add(Holiday(day=d.day, label=d.label))
    sv.audit(db, a, "holiday_create", str(d.day), d.label)
    db.commit()
    return {"ok": True}


@router.delete("/holidays/{hid}")
def del_holiday(hid: int, a: User = Depends(roles("admin")), db: Session = Depends(get_db)):
    h = db.get(Holiday, hid)
    if h:
        sv.audit(db, a, "holiday_delete", str(h.day), h.label)
        db.delete(h)
        db.commit()
    return {"ok": True}


@router.get("/leaves")
def leaves(u: User = Depends(current_user), db: Session = Depends(get_db)):
    users = {x.id: x for x in sv.scoped_agents(db, u)}
    out = db.scalars(select(Leave).where(Leave.user_id.in_(users)).order_by(Leave.start_day.desc())).all() if users else []
    return [{"id": l.id, "user_id": l.user_id, "name": sv.full_name(users[l.user_id]), "start_day": l.start_day,
             "end_day": l.end_day, "reason": l.reason} for l in out]


@router.post("/leaves", status_code=201)
def add_leave(d: LeaveIn, a: User = Depends(roles("admin")), db: Session = Depends(get_db)):
    agent = db.get(User, d.user_id)
    if not agent or d.end_day < d.start_day:
        raise HTTPException(400, "Agent ou période invalide.")
    db.add(Leave(user_id=d.user_id, start_day=d.start_day, end_day=d.end_day, reason=d.reason))
    sv.audit(db, a, "leave_create", sv.full_name(agent), f"{d.start_day} → {d.end_day} {d.reason}")
    db.commit()
    return {"ok": True}


@router.delete("/leaves/{lid}")
def del_leave(lid: int, a: User = Depends(roles("admin")), db: Session = Depends(get_db)):
    l = db.get(Leave, lid)
    if l:
        sv.audit(db, a, "leave_delete", str(l.user_id), f"{l.start_day} → {l.end_day}")
        db.delete(l)
        db.commit()
    return {"ok": True}


# ---------- calendrier ----------
@router.get("/calendar")
def calendar(month: str, user_id: int | None = None, u: User = Depends(current_user), db: Session = Depends(get_db)):
    try:
        y, m = (int(x) for x in month.split("-"))
        first = date(y, m, 1)
    except ValueError:
        raise HTTPException(400, "Mois invalide (format AAAA-MM).")
    last = (first.replace(day=28) + timedelta(days=4)).replace(day=1) - timedelta(days=1)
    users = sv.pick_users(db, u, user_id)
    ids = [x.id for x in users]
    hol = {h.day: h.label for h in db.scalars(select(Holiday).where(Holiday.day.between(first, last)))}
    lv = db.scalars(select(Leave).where(Leave.user_id.in_(ids), Leave.start_day <= last, Leave.end_day >= first)).all() if ids else []
    by = {(r["user_id"], r["day"]): r for r in sv.load_rows(db, users, first, last, sv.now_utc())}
    today = sv.today_local()
    days = []
    for i in range((last - first).days + 1):
        d = first + timedelta(days=i)
        counts = {"present": 0, "absent": 0, "leave": 0, "late": 0}
        single = None
        for x in users:
            r = by.get((x.id, d))
            if x.hire_date and d < x.hire_date:
                st = "none"
            elif d in hol:
                st = "holiday"
            elif any(l.user_id == x.id and l.start_day <= d <= l.end_day for l in lv):
                st = "leave"
            elif r:
                st = "present"
            elif d.isoweekday() not in sv.work_days(x):
                st = "off"
            elif d > today:
                st = "future"
            else:
                st = "absent"
            if st in counts:
                counts[st] += 1
            if r and r["late_min"] > 0:
                counts["late"] += 1
            single = {"status": st, "check_in": r["check_in"] if r else None, "check_out": r["check_out"] if r else None,
                      "late_min": r["late_min"] if r else 0, "effective_s": r["effective_s"] if r else 0}
        days.append({"day": d, "holiday": hol.get(d), "counts": counts, "single": single if len(users) == 1 else None})
    return {"month": month, "days": days, "agents": len(users)}


# ---------- notifications ----------
@router.get("/notifications")
def notifications(u: User = Depends(current_user), db: Session = Depends(get_db)):
    items = db.scalars(select(Notification).where(Notification.user_id == u.id).order_by(Notification.id.desc()).limit(30)).all()
    unread = db.scalar(select(func.count()).select_from(Notification).where(Notification.user_id == u.id, Notification.read.is_(False)))
    return {"unread": unread, "items": [{"id": n.id, "kind": n.kind, "message": n.message, "created_at": n.created_at, "read": n.read} for n in items]}


@router.post("/notifications/read-all")
def read_all(u: User = Depends(current_user), db: Session = Depends(get_db)):
    db.execute(update(Notification).where(Notification.user_id == u.id).values(read=True))
    db.commit()
    return {"ok": True}


# ---------- journaux ----------
@router.get("/logs")
def logs(user_id: int | None = None, action: str | None = None, start: date | None = None, end: date | None = None,
         limit: int = 500, a: User = Depends(roles("admin")), db: Session = Depends(get_db)):
    q = select(ActivityLog).order_by(ActivityLog.id.desc()).limit(min(limit, 2000))
    if user_id:
        q = q.where(ActivityLog.user_id == user_id)
    if action:
        q = q.where(ActivityLog.action == action)
    if start:
        q = q.where(ActivityLog.created_at >= sv.at(start, __import__("datetime").time(0, 0)))
    if end:
        q = q.where(ActivityLog.created_at < sv.at(end + timedelta(days=1), __import__("datetime").time(0, 0)))
    return [{"id": l.id, "user_name": l.user_name, "action": l.action, "detail": l.detail, "created_at": l.created_at}
            for l in db.scalars(q)]


@router.get("/audit")
def audit_log(limit: int = 500, a: User = Depends(roles("admin")), db: Session = Depends(get_db)):
    return [{"id": l.id, "actor_name": l.actor_name, "action": l.action, "target": l.target, "detail": l.detail,
             "created_at": l.created_at}
            for l in db.scalars(select(AuditLog).order_by(AuditLog.id.desc()).limit(min(limit, 2000)))]
