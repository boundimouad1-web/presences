"""Tâche de fond : détecte les dépassements de pause et envoie les alertes de retard."""
import asyncio
import logging
from datetime import datetime, time, timedelta, timezone

from sqlalchemy import select

from .config import settings
from .db import SessionLocal
from .models import ActivityLog, Attendance, BreakConfig, BreakRequest, User
from . import services as sv


async def tick() -> None:
    db = SessionLocal()
    try:
        now, day = sv.now_utc(), sv.today_local()
        # 1) dépassements de durée de pause
        started = db.scalars(select(BreakRequest).where(BreakRequest.status == "started",
                                                        BreakRequest.exceed_notified.is_(False))).all()
        for b in started:
            if sv.break_seconds(b, now) > b.allowed_minutes * 60:
                b.exceeded = True
                b.exceed_notified = True
                agent = db.get(User, b.user_id)
                cfg = db.get(BreakConfig, b.kind)
                label = cfg.label if cfg else b.kind
                sv.log(db, agent, "break_overrun", f"{label} : durée autorisée ({b.allowed_minutes} min) dépassée")
                db.commit()
                await sv.notify(db, sv.recipients(db, agent) | {agent.id}, "break_overrun",
                                f"{sv.full_name(agent)} a dépassé la durée autorisée ({label}, {b.allowed_minutes} min).")
        # 2) alertes de retard (une seule fois par agent et par jour)
        if sv.holiday_of(db, day):
            return
        start_utc = datetime.combine(day, time(0, 0), tzinfo=sv.TZ).astimezone(timezone.utc)
        for a in db.scalars(select(User).where(User.role == "agent", User.active.is_(True))).all():
            if sv.to_local(now).isoweekday() not in sv.work_days(a) or (a.hire_date and a.hire_date > day):
                continue
            s, e = sv.shift_bounds(a, day)
            if not (s + timedelta(minutes=settings.late_alert_grace_minutes) <= now < e):
                continue
            if db.scalar(select(Attendance.id).where(Attendance.user_id == a.id, Attendance.day == day)):
                continue
            if sv.on_leave(db, a.id, day):
                continue
            if db.scalar(select(ActivityLog.id).where(ActivityLog.user_id == a.id, ActivityLog.action == "late_alert",
                                                      ActivityLog.created_at >= start_utc)):
                continue
            sv.log(db, a, "late_alert", f"Pas de pointage {settings.late_alert_grace_minutes} min après le début de service")
            db.commit()
            await sv.notify(db, sv.recipients(db, a), "late",
                            f"{sv.full_name(a)} n'a pas encore pointé (service prévu à {s.strftime('%H:%M')}).")
    finally:
        db.close()


async def monitor_loop() -> None:
    while True:
        try:
            await tick()
        except Exception:
            logging.exception("Erreur dans la tâche de surveillance")
        await asyncio.sleep(15)
