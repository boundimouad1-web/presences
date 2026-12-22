import time as pytime

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import bearer, current_user
from ..models import User, UserSession
from ..schemas import LoginIn, PasswordIn, user_out
from ..security import create_token, decode_token, hash_password, verify_password
from .. import services as sv

router = APIRouter(prefix="/api/auth", tags=["authentification"])
FAILS: dict[str, list[float]] = {}  # protection contre la force brute : 5 essais / 5 minutes


@router.post("/login")
async def login(data: LoginIn, request: Request, db: Session = Depends(get_db)):
    key = f"{data.username.lower()}|{request.client.host if request.client else ''}"
    now = pytime.time()
    attempts = [t for t in FAILS.get(key, []) if now - t < 300]
    if len(attempts) >= 5:
        raise HTTPException(429, "Trop de tentatives. Réessayez dans quelques minutes.")
    u = db.scalar(select(User).where(User.username == data.username.strip().lower()))
    if not u or not u.active or not verify_password(data.password, u.password_hash):
        FAILS[key] = attempts + [now]
        sv.log(db, u, "login_failed", f"Identifiant saisi : {data.username[:50]}")
        db.commit()
        raise HTTPException(401, "Identifiant ou mot de passe incorrect.")
    FAILS.pop(key, None)
    token = create_token(db, u)
    sv.log(db, u, "login", f"IP {request.client.host if request.client else '?'}")
    db.commit()
    return {"token": token, "user": user_out(u)}


@router.post("/logout")
async def logout(cred: HTTPAuthorizationCredentials = Depends(bearer), db: Session = Depends(get_db)):
    res = decode_token(db, cred.credentials) if cred else None
    if res:
        user, sess = res
        sess.revoked = True
        sv.log(db, user, "logout")
        db.commit()
    return {"ok": True}


@router.get("/me")
def me(u: User = Depends(current_user)):
    return user_out(u)


@router.post("/change-password")
def change_password(data: PasswordIn, u: User = Depends(current_user), db: Session = Depends(get_db)):
    if not verify_password(data.current_password, u.password_hash):
        raise HTTPException(400, "Le mot de passe actuel est incorrect.")
    u.password_hash = hash_password(data.new_password)
    sv.log(db, u, "password_changed")
    db.commit()
    return {"ok": True}
