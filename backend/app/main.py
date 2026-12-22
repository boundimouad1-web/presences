import asyncio
import logging
import time as _time
from contextlib import asynccontextmanager
from datetime import time

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import select

from . import models
from .config import settings
from .db import Base, SessionLocal, engine
from .monitor import monitor_loop
from .routers import attendance, auth, breaks, dashboard, misc, reports, users
from .security import decode_token, hash_password
from .ws import hub


def init_db() -> None:
    for _ in range(30):
        try:
            Base.metadata.create_all(engine)
            break
        except Exception as e:  # base pas encore prête
            logging.warning("Base de données indisponible (%s), nouvelle tentative…", e)
            _time.sleep(2)
    with SessionLocal() as db:
        if not db.scalar(select(models.User).where(models.User.role == "admin")):
            db.add(models.User(username=settings.admin_username.lower(), first_name="Administrateur", last_name="Système",
                               password_hash=hash_password(settings.admin_password), role="admin"))
        if not db.scalar(select(models.BreakConfig)):
            db.add_all([
                models.BreakConfig(code="morning", label="Pause matin", minutes=20, window_start=time(9, 0), window_end=time(11, 30), position=1),
                models.BreakConfig(code="lunch", label="Pause déjeuner", minutes=60, window_start=time(12, 0), window_end=time(14, 30), position=2),
                models.BreakConfig(code="afternoon", label="Pause après-midi", minutes=20, window_start=time(15, 30), window_end=time(17, 30), position=3),
            ])
        db.commit()


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    task = asyncio.create_task(monitor_loop())
    yield
    task.cancel()


app = FastAPI(title="Plateforme de présences", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=settings.cors_origins.split(","), allow_methods=["*"], allow_headers=["*"])
for r in (auth, users, attendance, breaks, dashboard, reports, misc):
    app.include_router(r.router)


@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.websocket("/ws")
async def ws_endpoint(ws: WebSocket, token: str = ""):
    with SessionLocal() as db:
        res = decode_token(db, token)
    if not res:
        await ws.accept()
        await ws.close(code=4401)
        return
    user = res[0]
    await hub.connect(user.id, ws)
    try:
        while True:
            await ws.receive_text()
    except WebSocketDisconnect:
        pass
    finally:
        hub.disconnect(user.id, ws)
