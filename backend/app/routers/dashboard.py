from datetime import date, timedelta

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import roles
from ..models import Attendance, BreakRequest, User
from .. import services as sv

router = APIRouter(prefix="/api", tags=["tableau de bord"])
DAYS_FR = ["lun.", "mar.", "mer.", "jeu.", "ven.", "sam.", "dim."]


@router.get("/dashboard")
def dashboard(u: User = Depends(roles("admin", "manager")), db: Session = Depends(get_db)):
    now, day = sv.now_utc(), sv.today_local()
    agents = [a for a in sv.scoped_agents(db, u) if a.active]
    ids = [a.id for a in agents]
    atts = {a.user_id: a for a in db.scalars(select(Attendance).where(Attendance.day == day, Attendance.user_id.in_(ids)))} if ids else {}
    brs: dict = {}
    for b in (db.scalars(select(BreakRequest).where(BreakRequest.day == day, BreakRequest.user_id.in_(ids))).all() if ids else []):
        brs.setdefault(b.user_id, []).append(b)
    hol = sv.holiday_of(db, day)
    labels = {c.code: c.label for c in sv.configs(db)}
    rows, active, pending = [], [], []
    k = dict(total=len(agents), present=0, absent=0, on_break=0, pending=0, overruns=0, done=0)
    split: dict = {}
    for a in agents:
        att, bl = atts.get(a.id), brs.get(a.id, [])
        started = next((b for b in bl if b.status == "started"), None)
        row = {"user_id": a.id, "name": sv.full_name(a), "team": a.team.name if a.team else "", "check_in": None,
               "check_out": None, "present_s": None, "break_s": None, "effective_s": None, "remaining_s": None,
               "late_min": 0, "current_break": None}
        if att:
            row.update(sv.summarize(a, att, bl, now))
            over = any(sv.break_exceeded(b, now) for b in bl if b.status in ("started", "completed"))
            if att.check_out:
                status = "done"; k["done"] += 1
            elif started:
                status = "overrun" if sv.break_exceeded(started, now) else "on_break"
                k["on_break"] += 1; k["present"] += 1
            else:
                status = "present"; k["present"] += 1
            k["overruns"] += 1 if over else 0
        else:
            s, _ = sv.shift_bounds(a, day)
            if sv.on_leave(db, a.id, day):
                status = "leave"
            elif hol or sv.to_local(now).isoweekday() not in sv.work_days(a):
                status = "off"
            elif now < s:
                status = "expected"
            else:
                status = "absent"; k["absent"] += 1
        row["status"] = status
        split[status] = split.get(status, 0) + 1
        if started:
            row["current_break"] = labels.get(started.kind, started.kind)
            active.append({"id": started.id, "user_id": a.id, "name": sv.full_name(a), "label": labels.get(started.kind, started.kind),
                           "started_at": started.started_at, "allowed_minutes": started.allowed_minutes})
        for b in bl:
            if b.status == "pending":
                k["pending"] += 1
                pending.append({"id": b.id, "user_id": a.id, "name": sv.full_name(a), "label": labels.get(b.kind, b.kind),
                                "requested_at": b.requested_at, "can_decide": u.role == "admin" or (u.can_decide_breaks and a.manager_id == u.id)})
        rows.append(row)
    wk = []
    wrows = sv.load_rows(db, agents, day - timedelta(days=6), day, now)
    for i in range(6, -1, -1):
        d = day - timedelta(days=i)
        r = [x for x in wrows if x["day"] == d]
        wk.append({"label": DAYS_FR[d.weekday()] + f" {d.day}", "presents": len(r),
                   "retards": sum(1 for x in r if x["late_min"] > 0), "depassements": sum(x["overruns"] for x in r)})
    return {"server_now": now, "day": day, "holiday": hol, "kpis": k, "rows": rows, "active": active,
            "pending": sorted(pending, key=lambda x: x["requested_at"]), "week": wk,
            "split": [{"status": s, "value": v} for s, v in split.items()]}


@router.get("/stats")
def stats(start: str | None = None, end: str | None = None, group: str = "day", user_id: int | None = None,
          team_id: int | None = None, u: User = Depends(roles("admin", "manager")), db: Session = Depends(get_db)):
    e = date.fromisoformat(end) if end else sv.today_local()
    s = date.fromisoformat(start) if start else e.replace(day=1)
    fn = sv.KEYFUNCS.get(group, sv.KEYFUNCS["day"])
    rows = sv.load_rows(db, sv.pick_users(db, u, user_id, team_id), s, e, sv.now_utc())
    return sv.aggregate(rows, fn)
