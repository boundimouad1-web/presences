from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import roles
from ..models import Attendance, BreakConfig, BreakRequest, User
from ..schemas import BreakReqIn, DecideIn
from .. import services as sv

router = APIRouter(prefix="/api/breaks", tags=["pauses"])


def _own(db, u, bid) -> BreakRequest:
    b = db.get(BreakRequest, bid)
    if not b or b.user_id != u.id:
        raise HTTPException(404, "Demande introuvable.")
    return b


def _label(db, kind) -> str:
    c = db.get(BreakConfig, kind)
    return c.label if c else kind


def _can_decide(viewer: User, agent: User) -> bool:
    return viewer.role == "admin" or (viewer.role == "manager" and viewer.can_decide_breaks and agent.manager_id == viewer.id)


@router.post("/request")
async def request_break(d: BreakReqIn, u: User = Depends(roles("agent")), db: Session = Depends(get_db)):
    cfg = db.get(BreakConfig, d.kind)
    if not cfg:
        raise HTTPException(400, "Type de pause inconnu.")
    state = sv.agent_state(db, u)
    item = next(i for i in state["items"] if i["kind"] == d.kind)
    if item["state"] != "available":
        raise HTTPException(400, "Cette pause est déjà utilisée ou en cours.")
    if item["locked_reason"]:
        raise HTTPException(400, item["locked_reason"])
    b = BreakRequest(user_id=u.id, day=sv.today_local(), kind=cfg.code, status="pending",
                     requested_at=sv.now_utc(), allowed_minutes=cfg.minutes)
    db.add(b)
    sv.log(db, u, "break_request", cfg.label)
    db.commit()
    rec = sv.recipients(db, u)
    await sv.notify(db, rec, "break_request", f"Nouvelle demande de pause ({cfg.label}) de {sv.full_name(u)}.")
    await sv.refresh(rec | {u.id})
    return sv.agent_state(db, u)


@router.post("/{bid}/cancel")
async def cancel(bid: int, u: User = Depends(roles("agent")), db: Session = Depends(get_db)):
    b = _own(db, u, bid)
    if b.status not in ("pending", "approved"):
        raise HTTPException(400, "Cette demande ne peut plus être annulée.")
    b.status = "cancelled"
    sv.log(db, u, "break_cancel", _label(db, b.kind))
    db.commit()
    await sv.refresh(sv.recipients(db, u) | {u.id})
    return sv.agent_state(db, u)


@router.post("/{bid}/start")
async def start(bid: int, u: User = Depends(roles("agent")), db: Session = Depends(get_db)):
    b = _own(db, u, bid)
    if b.status != "approved":
        raise HTTPException(400, "Votre demande doit d'abord être acceptée.")
    att = db.scalar(select(Attendance).where(Attendance.user_id == u.id, Attendance.day == sv.today_local()))
    if not att or att.check_out:
        raise HTTPException(400, "Vous devez être en service pour démarrer une pause.")
    b.status, b.started_at = "started", sv.now_utc()
    label = _label(db, b.kind)
    sv.log(db, u, "break_start", f"{label} à {sv.to_local(b.started_at).strftime('%H:%M:%S')}")
    db.commit()
    rec = sv.recipients(db, u)
    await sv.notify(db, rec, "break_start", f"{sv.full_name(u)} a commencé sa pause ({label}).")
    await sv.refresh(rec | {u.id})
    return sv.agent_state(db, u)


@router.post("/{bid}/end")
async def end(bid: int, u: User = Depends(roles("agent")), db: Session = Depends(get_db)):
    b = _own(db, u, bid)
    if b.status != "started":
        raise HTTPException(400, "Aucune pause en cours pour cette demande.")
    b.ended_at = sv.now_utc()
    b.duration_seconds = sv.break_seconds(b, b.ended_at)
    b.exceeded = b.duration_seconds > b.allowed_minutes * 60
    b.status = "completed"
    label = _label(db, b.kind)
    mins = b.duration_seconds // 60
    sv.log(db, u, "break_end", f"{label} : retour à {sv.to_local(b.ended_at).strftime('%H:%M:%S')}, durée {mins} min"
           + (" (dépassement)" if b.exceeded else ""))
    db.commit()
    rec = sv.recipients(db, u)
    await sv.notify(db, rec, "break_end", f"{sv.full_name(u)} est de retour ({label}, {mins} min"
                    + (", durée dépassée)." if b.exceeded else ")."))
    await sv.refresh(rec | {u.id})
    return sv.agent_state(db, u)


@router.post("/{bid}/decide")
async def decide(bid: int, d: DecideIn, u: User = Depends(roles("admin", "manager")), db: Session = Depends(get_db)):
    b = db.get(BreakRequest, bid)
    if not b:
        raise HTTPException(404, "Demande introuvable.")
    agent = db.get(User, b.user_id)
    if not _can_decide(u, agent):
        raise HTTPException(403, "Vous n'avez pas l'autorisation de décider pour cet agent.")
    if b.status != "pending":
        raise HTTPException(400, "Cette demande a déjà été traitée.")
    b.status = "approved" if d.accept else "rejected"
    b.decided_by, b.decided_at = u.id, sv.now_utc()
    label = _label(db, b.kind)
    sv.log(db, u, "break_approved" if d.accept else "break_rejected", f"{label} – {sv.full_name(agent)}")
    db.commit()
    await sv.notify(db, [agent.id], "break_approved" if d.accept else "break_rejected",
                    f"Votre demande de pause ({label}) a été {'acceptée' if d.accept else 'refusée'}.")
    await sv.refresh(sv.recipients(db, agent) | {agent.id})
    return {"ok": True}


@router.get("")
def list_breaks(start: str | None = None, end: str | None = None, status: str | None = None, user_id: int | None = None,
                u: User = Depends(roles("admin", "manager")), db: Session = Depends(get_db)):
    s = date.fromisoformat(start) if start else sv.today_local()
    e = date.fromisoformat(end) if end else s
    users = {x.id: x for x in sv.pick_users(db, u, user_id)}
    if not users:
        return []
    q = select(BreakRequest).where(BreakRequest.user_id.in_(users), BreakRequest.day.between(s, e))
    if status:
        q = q.where(BreakRequest.status == status)
    now = sv.now_utc()
    labels = {c.code: c.label for c in sv.configs(db)}
    names = {x.id: sv.full_name(x) for x in db.scalars(select(User)).all()}
    out = []
    for b in db.scalars(q.order_by(BreakRequest.requested_at.desc())).all():
        a = users[b.user_id]
        out.append({"id": b.id, "user_id": a.id, "name": sv.full_name(a), "team": a.team.name if a.team else "",
                    "day": b.day, "kind": b.kind, "label": labels.get(b.kind, b.kind), "status": b.status,
                    "requested_at": b.requested_at, "decided_at": b.decided_at, "decided_by": names.get(b.decided_by),
                    "started_at": b.started_at, "ended_at": b.ended_at, "seconds": sv.break_seconds(b, now),
                    "allowed_minutes": b.allowed_minutes, "exceeded": sv.break_exceeded(b, now),
                    "can_decide": b.status == "pending" and _can_decide(u, a)})
    return out
