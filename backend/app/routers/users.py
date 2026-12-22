from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import roles
from ..models import Attendance, BreakRequest, Leave, Notification, User, UserSession
from ..schemas import UserIn, user_out
from ..security import hash_password
from .. import services as sv

router = APIRouter(prefix="/api/users", tags=["utilisateurs"])


def _apply(u: User, d: UserIn, db: Session) -> None:
    u.username = d.username.lower()
    u.first_name, u.last_name, u.role = d.first_name.strip(), d.last_name.strip(), d.role
    u.team_id, u.hire_date = d.team_id, d.hire_date
    u.shift_start, u.shift_end = d.shift_start, d.shift_end
    u.work_days = ",".join(str(x) for x in d.work_days)
    u.can_decide_breaks = d.can_decide_breaks if d.role == "manager" else False
    u.active = d.active
    mgr = None
    if d.manager_id and d.role == "agent":
        mgr = db.get(User, d.manager_id)
        if not mgr or mgr.role not in ("manager", "admin"):
            raise HTTPException(400, "Le responsable sélectionné est invalide.")
    u.manager_id = mgr.id if mgr else None


def _last_admin(db: Session, u: User) -> bool:
    n = db.query(User).filter(User.role == "admin", User.active.is_(True), User.id != u.id).count()
    return n == 0


@router.get("")
def list_users(u: User = Depends(roles("admin", "manager")), db: Session = Depends(get_db)):
    if u.role == "admin":
        us = db.scalars(select(User).order_by(User.role, User.last_name, User.first_name)).all()
    else:
        us = sv.scoped_agents(db, u)
    return [user_out(x) for x in us]


@router.post("", status_code=201)
def create_user(d: UserIn, admin: User = Depends(roles("admin")), db: Session = Depends(get_db)):
    if not d.password:
        raise HTTPException(422, "Le mot de passe est obligatoire (8 caractères minimum).")
    if db.scalar(select(User.id).where(User.username == d.username.lower())):
        raise HTTPException(409, "Cet identifiant existe déjà.")
    u = User(password_hash=hash_password(d.password))
    _apply(u, d, db)
    db.add(u)
    db.flush()
    sv.audit(db, admin, "user_create", u.username, f"rôle={u.role}")
    db.commit()
    return user_out(u)


@router.put("/{uid}")
def update_user(uid: int, d: UserIn, admin: User = Depends(roles("admin")), db: Session = Depends(get_db)):
    u = db.get(User, uid)
    if not u:
        raise HTTPException(404, "Utilisateur introuvable.")
    if db.scalar(select(User.id).where(User.username == d.username.lower(), User.id != uid)):
        raise HTTPException(409, "Cet identifiant existe déjà.")
    if u.role == "admin" and (d.role != "admin" or not d.active) and _last_admin(db, u):
        raise HTTPException(400, "Impossible : il doit rester au moins un administrateur actif.")
    old = f"{u.username}/{u.role}/{u.shift_start}-{u.shift_end}/actif={u.active}"
    _apply(u, d, db)
    if d.password:
        u.password_hash = hash_password(d.password)
        db.execute(update(UserSession).where(UserSession.user_id == u.id).values(revoked=True))
    sv.audit(db, admin, "user_update", u.username, f"avant: {old}" + (" ; mot de passe réinitialisé" if d.password else ""))
    db.commit()
    return user_out(u)


@router.post("/{uid}/toggle")
def toggle_user(uid: int, admin: User = Depends(roles("admin")), db: Session = Depends(get_db)):
    u = db.get(User, uid)
    if not u:
        raise HTTPException(404, "Utilisateur introuvable.")
    if u.active and u.role == "admin" and _last_admin(db, u):
        raise HTTPException(400, "Impossible de désactiver le dernier administrateur actif.")
    u.active = not u.active
    if not u.active:
        db.execute(update(UserSession).where(UserSession.user_id == u.id).values(revoked=True))
    sv.audit(db, admin, "user_activate" if u.active else "user_deactivate", u.username)
    db.commit()
    return user_out(u)


@router.delete("/{uid}")
def delete_user(uid: int, admin: User = Depends(roles("admin")), db: Session = Depends(get_db)):
    u = db.get(User, uid)
    if not u:
        raise HTTPException(404, "Utilisateur introuvable.")
    if u.id == admin.id:
        raise HTTPException(400, "Vous ne pouvez pas supprimer votre propre compte.")
    if u.role == "admin" and _last_admin(db, u):
        raise HTTPException(400, "Impossible de supprimer le dernier administrateur.")
    for model in (Attendance, BreakRequest, Leave, Notification, UserSession):
        db.execute(delete(model).where(model.user_id == u.id))
    db.execute(update(User).where(User.manager_id == u.id).values(manager_id=None))
    sv.audit(db, admin, "user_delete", u.username, f"{sv.full_name(u)} ({u.role}) et son historique supprimés")
    db.delete(u)
    db.commit()
    return {"ok": True}
