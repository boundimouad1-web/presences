from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..config import settings
from ..db import get_db
from ..deps import current_user, roles
from ..models import Attendance, BreakRequest, User
from ..schemas import AttendanceEdit
from .. import services as sv

router = APIRouter(prefix="/api/attendance", tags=["pointage"])


@router.get("/me")
def my_state(u: User = Depends(roles("agent")), db: Session = Depends(get_db)):
    return sv.agent_state(db, u)


@router.post("/check-in")
async def check_in(u: User = Depends(roles("agent")), db: Session = Depends(get_db)):
    day = sv.today_local()
    if db.scalar(select(Attendance.id).where(Attendance.user_id == u.id, Attendance.day == day)):
        raise HTTPException(400, "Vous avez déjà pointé votre arrivée aujourd'hui.")
    att = Attendance(user_id=u.id, day=day, check_in=sv.now_utc())
    db.add(att)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(400, "Vous avez déjà pointé votre arrivée aujourd'hui.")
    late = sv.summarize(u, att, [], att.check_in)["late_min"]
    sv.log(db, u, "check_in", f"Arrivée à {sv.to_local(att.check_in).strftime('%H:%M:%S')}" + (f" (retard {late} min)" if late else ""))
    db.commit()
    rec = sv.recipients(db, u)
    if late > settings.late_alert_grace_minutes:
        await sv.notify(db, rec, "late", f"{sv.full_name(u)} a pointé avec {late} min de retard.")
    await sv.refresh(rec | {u.id})
    return sv.agent_state(db, u)


@router.post("/check-out")
async def check_out(u: User = Depends(roles("agent")), db: Session = Depends(get_db)):
    day = sv.today_local()
    att = db.scalar(select(Attendance).where(Attendance.user_id == u.id, Attendance.day == day))
    if not att:
        raise HTTPException(400, "Vous n'avez pas pointé votre arrivée aujourd'hui.")
    if att.check_out:
        raise HTTPException(400, "Votre départ est déjà pointé.")
    brs = db.scalars(select(BreakRequest).where(BreakRequest.user_id == u.id, BreakRequest.day == day)).all()
    if any(b.status == "started" for b in brs):
        raise HTTPException(400, "Terminez votre pause (« Je suis de retour ») avant de pointer votre départ.")
    for b in brs:
        if b.status in ("pending", "approved"):
            b.status = "cancelled"
    att.check_out = sv.now_utc()
    sv.log(db, u, "check_out", f"Départ à {sv.to_local(att.check_out).strftime('%H:%M:%S')}")
    db.commit()
    await sv.refresh(sv.recipients(db, u) | {u.id})
    return sv.agent_state(db, u)


@router.get("")
def history(user_id: int | None = None, team_id: int | None = None, start: str | None = None, end: str | None = None,
            u: User = Depends(current_user), db: Session = Depends(get_db)):
    from datetime import date
    e = date.fromisoformat(end) if end else sv.today_local()
    s = date.fromisoformat(start) if start else e - timedelta(days=30)
    if (e - s).days > 400:
        raise HTTPException(400, "Période trop longue (400 jours maximum).")
    users = sv.pick_users(db, u, user_id, team_id)
    return sv.load_rows(db, users, s, e, sv.now_utc())


@router.put("/{aid}")
async def correct(aid: int, d: AttendanceEdit, admin: User = Depends(roles("admin")), db: Session = Depends(get_db)):
    att = db.get(Attendance, aid)
    if not att:
        raise HTTPException(404, "Pointage introuvable.")
    if d.check_out and d.check_out <= d.check_in:
        raise HTTPException(400, "L'heure de départ doit être postérieure à l'heure d'arrivée.")
    agent = db.get(User, att.user_id)
    fmt = lambda x: sv.to_local(x).strftime("%d/%m/%Y %H:%M:%S") if x else "—"
    sv.audit(db, admin, "attendance_edit", f"{sv.full_name(agent)} – {att.day}",
             f"Arrivée {fmt(att.check_in)} → {fmt(d.check_in)} ; départ {fmt(att.check_out)} → {fmt(d.check_out)} ; motif : {d.reason}")
    sv.log(db, agent, "attendance_corrected", f"Corrigé par {sv.full_name(admin)} : {d.reason}")
    att.check_in, att.check_out = d.check_in, d.check_out
    db.commit()
    await sv.refresh(sv.recipients(db, agent) | {agent.id})
    return {"ok": True}
