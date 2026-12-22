from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from .db import get_db
from .security import decode_token

bearer = HTTPBearer(auto_error=False)


def current_user(cred: HTTPAuthorizationCredentials | None = Depends(bearer), db: Session = Depends(get_db)):
    res = decode_token(db, cred.credentials) if cred else None
    if not res:
        raise HTTPException(401, "Session expirée ou invalide. Veuillez vous reconnecter.")
    return res[0]


def roles(*allowed: str):
    def dep(user=Depends(current_user)):
        if user.role not in allowed:
            raise HTTPException(403, "Vous n'avez pas l'autorisation d'effectuer cette action.")
        return user
    return dep
