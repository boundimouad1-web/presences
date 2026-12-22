import uuid
from datetime import timedelta

import bcrypt
import jwt

from .config import settings
from .models import User, UserSession, utcnow


def hash_password(p: str) -> str:
    return bcrypt.hashpw(p.encode(), bcrypt.gensalt(rounds=12)).decode()


def verify_password(p: str, h: str) -> bool:
    try:
        return bcrypt.checkpw(p.encode(), h.encode())
    except ValueError:
        return False


def create_token(db, user: User) -> str:
    jti = uuid.uuid4().hex
    exp = utcnow() + timedelta(hours=settings.access_token_hours)
    db.add(UserSession(id=jti, user_id=user.id, expires_at=exp))
    db.commit()
    return jwt.encode({"sub": str(user.id), "jti": jti, "role": user.role, "exp": exp},
                      settings.secret_key, algorithm="HS256")


def decode_token(db, token: str):
    """Renvoie (utilisateur, session) si le jeton est valide, non révoqué et non expiré."""
    try:
        p = jwt.decode(token, settings.secret_key, algorithms=["HS256"])
        sess = db.get(UserSession, p["jti"])
        if not sess or sess.revoked or sess.expires_at < utcnow():
            return None
        user = db.get(User, int(p["sub"]))
    except (jwt.PyJWTError, KeyError, ValueError):
        return None
    if not user or not user.active:
        return None
    return user, sess
