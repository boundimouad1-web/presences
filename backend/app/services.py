"""Logique métier : tous les calculs de temps sont faits ici, côté serveur."""
from collections import defaultdict
from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

from sqlalchemy import select

from .config import settings
from .models import (ActivityLog, Attendance, AuditLog, BreakConfig, BreakRequest, Holiday, Leave,
                     Notification, User)
from .schemas import hhmm, user_out
from .ws import hub

TZ = ZoneInfo(settings.timezone)
ACTIVE = ("pending", "approved", "started")


# ---------- temps ----------
def now_utc() -> datetime:
    return datetime.now(timezone.utc)


def to_local(dt):
    return dt.astimezone(TZ) if dt else None


def today_local() -> date:
    return datetime.now(TZ).date()


def at(day: date, t: time) -> datetime:
    return datetime.combine(day, t, tzinfo=TZ)


def shift_bounds(u: User, day: date):
    s, e = at(day, u.shift_start), at(day, u.shift_end)
    if e <= s:  # équipe de nuit
        e += timedelta(days=1)
    return s, e


def work_days(u: User) -> set[int]:
    return {int(x) for x in u.work_days.split(",") if x}


def full_name(u) -> str:
    return f"{u.first_name} {u.last_name}" if u else ""


# ---------- journaux et notifications ----------
def log(db, user, action: str, detail: str = "") -> None:
    db.add(ActivityLog(user_id=user.id if user else None, user_name=full_name(user), action=action, detail=detail))


def audit(db, actor, action: str, target: str = "", detail: str = "") -> None:
    db.add(AuditLog(actor_id=actor.id, actor_name=full_name(actor), action=action, target=target, detail=detail))


async def notify(db, user_ids, kind: str, message: str) -> None:
    ids = {i for i in user_ids if i}
    for i in ids:
        db.add(Notification(user_id=i, kind=kind, message=message))
    db.commit()
    await hub.send(ids, {"type": "notification", "kind": kind, "message": message})


async def refresh(user_ids) -> None:
    await hub.send(set(user_ids), {"type": "refresh"})


def recipients(db, agent: User) -> set[int]:
    ids = set(db.scalars(select(User.id).where(User.role == "admin", User.active.is_(True))))
    if agent.manager_id:
        ids.add(agent.manager_id)
    return ids


# ---------- portée des données ----------
def configs(db):
    return db.scalars(select(BreakConfig).order_by(BreakConfig.position)).all()


def scoped_agents(db, viewer: User):
    q = select(User).where(User.role == "agent").order_by(User.last_name, User.first_name)
    if viewer.role == "manager":
        q = q.where(User.manager_id == viewer.id)
    elif viewer.role == "agent":
        q = q.where(User.id == viewer.id)
    return db.scalars(q).all()


def pick_users(db, viewer, user_id=None, team_id=None):
    us = scoped_agents(db, viewer)
    if user_id:
        us = [x for x in us if x.id == user_id]
    if team_id:
        us = [x for x in us if x.team_id == team_id]
    return us


def on_leave(db, uid: int, day: date) -> bool:
    return db.scalar(select(Leave.id).where(Leave.user_id == uid, Leave.start_day <= day, Leave.end_day >= day)) is not None


def holiday_of(db, day: date):
    h = db.scalar(select(Holiday).where(Holiday.day == day))
    return h.label if h else None


# ---------- calculs ----------
def break_seconds(b: BreakRequest, now: datetime) -> int:
    if not b.started_at:
        return 0
    return max(0, int(((b.ended_at or now) - b.started_at).total_seconds()))


def break_exceeded(b: BreakRequest, now: datetime) -> bool:
    return bool(b.exceeded or (b.started_at and not b.ended_at and break_seconds(b, now) > b.allowed_minutes * 60))


def summarize(u: User, att: Attendance, brs, now: datetime) -> dict:
    s, e = shift_bounds(u, att.day)
    end = att.check_out or now
    present = max(0, int((end - att.check_in).total_seconds()))
    bsec = sum(break_seconds(b, now) for b in brs if b.status in ("started", "completed"))
    return {
        "check_in": att.check_in, "check_out": att.check_out,
        "present_s": present, "break_s": bsec, "effective_s": max(0, present - bsec),
        "late_min": max(0, int((att.check_in - s).total_seconds() // 60)),
        "overtime_min": max(0, int((att.check_out - e).total_seconds() // 60)) if att.check_out else 0,
        "planned_s": int((e - s).total_seconds()),
        "remaining_s": None if att.check_out else max(0, int((e - now).total_seconds())),
    }


def day_row(u: User, att: Attendance, brs, now: datetime) -> dict:
    bmap = {}
    for b in brs:
        if b.status in ("started", "completed"):
            bmap[b.kind] = {"id": b.id, "start": b.started_at, "end": b.ended_at,
                            "seconds": break_seconds(b, now), "allowed": b.allowed_minutes,
                            "exceeded": break_exceeded(b, now)}
    return {"id": att.id, "user_id": u.id, "name": full_name(u), "team": u.team.name if u.team else "",
            "day": att.day, **summarize(u, att, brs, now), "breaks": bmap,
            "overruns": sum(1 for v in bmap.values() if v["exceeded"])}


def load_rows(db, users, start: date, end: date, now: datetime):
    ids = [u.id for u in users]
    if not ids:
        return []
    atts = db.scalars(select(Attendance).where(Attendance.user_id.in_(ids), Attendance.day.between(start, end))
                      .order_by(Attendance.day.desc(), Attendance.user_id)).all()
    brs = db.scalars(select(BreakRequest).where(BreakRequest.user_id.in_(ids), BreakRequest.day.between(start, end))).all()
    by = defaultdict(list)
    for b in brs:
        by[(b.user_id, b.day)].append(b)
    umap = {u.id: u for u in users}
    return [day_row(umap[a.user_id], a, by[(a.user_id, a.day)], now) for a in atts]


def aggregate(rows, keyfn):
    out: dict = {}
    for r in rows:
        k = keyfn(r)
        a = out.setdefault(k, {"key": k, "pointages": 0, "present_s": 0, "break_s": 0, "effective_s": 0,
                               "late_count": 0, "late_min": 0, "overtime_min": 0, "overruns": 0, "planned_s": 0})
        a["pointages"] += 1
        a["present_s"] += r["present_s"]
        a["break_s"] += r["break_s"]
        a["effective_s"] += r["effective_s"]
        a["late_count"] += 1 if r["late_min"] > 0 else 0
        a["late_min"] += r["late_min"]
        a["overtime_min"] += r["overtime_min"]
        a["overruns"] += r["overruns"]
        a["planned_s"] += r["planned_s"]
    return sorted(out.values(), key=lambda x: x["key"])


KEYFUNCS = {
    "day": lambda r: r["day"].isoformat(),
    "week": lambda r: f"{r['day'].isocalendar()[0]}-S{r['day'].isocalendar()[1]:02d}",
    "month": lambda r: r["day"].strftime("%Y-%m"),
    "agent": lambda r: r["name"],
    "team": lambda r: r["team"] or "Sans équipe",
}


# ---------- état agent ----------
def req_dict(b: BreakRequest, now: datetime) -> dict:
    return {"id": b.id, "status": b.status, "requested_at": b.requested_at, "decided_at": b.decided_at,
            "started_at": b.started_at, "ended_at": b.ended_at, "allowed_minutes": b.allowed_minutes,
            "duration_seconds": b.duration_seconds if b.ended_at else (break_seconds(b, now) if b.started_at else None),
            "exceeded": break_exceeded(b, now)}


def agent_state(db, u: User) -> dict:
    now, day = now_utc(), today_local()
    lt = to_local(now)
    att = db.scalar(select(Attendance).where(Attendance.user_id == u.id, Attendance.day == day))
    brs = db.scalars(select(BreakRequest).where(BreakRequest.user_id == u.id, BreakRequest.day == day)
                     .order_by(BreakRequest.id)).all()
    busy = any(b.status in ACTIVE for b in brs)
    items = []
    for c in configs(db):
        mine = [b for b in brs if b.kind == c.code]
        live = next((b for b in mine if b.status in ACTIVE), None)
        done = next((b for b in reversed(mine) if b.status == "completed"), None)
        req = live or done
        state = req.status if req else "available"
        reason = None
        if state == "available":
            if not att:
                reason = "Vous n'avez pas encore commencé votre service."
            elif att.check_out:
                reason = "Votre journée est terminée."
            elif busy:
                reason = "Une autre pause est déjà en cours ou en attente."
            elif not (c.window_start <= lt.time() <= c.window_end):
                reason = f"Disponible entre {hhmm(c.window_start)} et {hhmm(c.window_end)}."
        items.append({"kind": c.code, "label": c.label, "allowed_minutes": c.minutes,
                      "window_start": hhmm(c.window_start), "window_end": hhmm(c.window_end),
                      "state": state, "request": req_dict(req, now) if req else None,
                      "locked_reason": reason, "last_status": mine[-1].status if mine else None})
    return {"server_now": now, "day": day, "user": user_out(u),
            "attendance": summarize(u, att, brs, now) if att else None,
            "items": items, "holiday": holiday_of(db, day), "on_leave": on_leave(db, u.id, day)}
