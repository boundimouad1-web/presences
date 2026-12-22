from datetime import date, timedelta
from io import BytesIO
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import roles
from ..models import User
from .. import services as sv

router = APIRouter(prefix="/api/reports", tags=["rapports"])
HEAD = PatternFill("solid", fgColor="1F3A5F")
THIN = Side(style="thin", color="D0D5DD")


def hm(s: int) -> str:
    return f"{s // 3600:02d}:{s % 3600 // 60:02d}"


def hms_local(dt):
    return sv.to_local(dt).strftime("%H:%M:%S") if dt else ""


def date_range(mode, d, start, end):
    if mode == "day":
        return d, d
    if mode == "week":
        s = d - timedelta(days=d.weekday())
        return s, s + timedelta(days=6)
    if mode == "month":
        s = d.replace(day=1)
        return s, (s.replace(day=28) + timedelta(days=4)).replace(day=1) - timedelta(days=1)
    if not start or not end or start > end:
        raise HTTPException(400, "Période personnalisée invalide.")
    return start, end


def sheet(ws, headers, data):
    ws.append(headers)
    for r in data:
        ws.append(r)
    for c in ws[1]:
        c.font, c.fill = Font(bold=True, color="FFFFFF"), HEAD
        c.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
    ws.row_dimensions[1].height = 32
    ws.freeze_panes = "A2"
    for i, col in enumerate(ws.columns, 1):
        w = max((len(str(c.value)) if c.value is not None else 0) for c in col)
        ws.column_dimensions[get_column_letter(i)].width = min(max(12, w + 3), 40)
    for row in ws.iter_rows(min_row=2):
        for c in row:
            c.border = Border(top=THIN, bottom=THIN, left=THIN, right=THIN)


@router.get("/export")
def export(mode: Literal["day", "week", "month", "custom"] = "day", day: date | None = None, start: date | None = None,
           end: date | None = None, user_id: int | None = None, team_id: int | None = None,
           admin: User = Depends(roles("admin")), db: Session = Depends(get_db)):
    s, e = date_range(mode, day or sv.today_local(), start, end)
    if (e - s).days > 366:
        raise HTTPException(400, "Période trop longue (366 jours maximum).")
    users = sv.pick_users(db, admin, user_id, team_id)
    rows = sv.load_rows(db, users, s, e, sv.now_utc())
    rows.sort(key=lambda r: (r["day"], r["name"]))
    cfgs = sv.configs(db)
    wb = Workbook()
    ws = wb.active
    ws.title = "Pointages"
    headers = ["Nom et prénom", "Équipe", "Date", "Début de service", "Fin de service", "Temps total de présence"]
    for c in cfgs:
        headers += [f"{c.label} – départ", f"{c.label} – retour", f"{c.label} – durée"]
    headers += ["Total des pauses", "Temps de travail effectif", "Retard (min)", "Heures supplémentaires (min)",
                "Durée prévue", "Écart prévu / réel"]
    data = []
    for r in rows:
        line = [r["name"], r["team"], r["day"], hms_local(r["check_in"]), hms_local(r["check_out"]), hm(r["present_s"])]
        for c in cfgs:
            b = r["breaks"].get(c.code)
            line += [hms_local(b["start"]), hms_local(b["end"]) or ("en cours" if b else ""),
                     hm(b["seconds"]) if b else ""] if b else ["", "", ""]
        diff = r["present_s"] - r["planned_s"] if r["check_out"] else None
        line += [hm(r["break_s"]), hm(r["effective_s"]), r["late_min"], r["overtime_min"], hm(r["planned_s"]),
                 ("" if diff is None else ("-" if diff < 0 else "+") + hm(abs(diff)))]
        data.append(line)
    sheet(ws, headers, data)
    for row in ws.iter_rows(min_row=2, min_col=3, max_col=3):
        row[0].number_format = "DD/MM/YYYY"
    shead = ["Pointages", "Temps de présence", "Pauses", "Travail effectif", "Retards (nb)", "Retards (min)",
             "Heures sup. (min)", "Dépassements de pause", "Durée prévue"]
    for title, key, label in [("Par jour", "day", "Jour"), ("Par semaine", "week", "Semaine"), ("Par mois", "month", "Mois"),
                              ("Par agent", "agent", "Agent"), ("Par équipe", "team", "Équipe")]:
        agg = sv.aggregate(rows, sv.KEYFUNCS[key])
        sheet(wb.create_sheet(title), [label] + shead,
              [[a["key"], a["pointages"], hm(a["present_s"]), hm(a["break_s"]), hm(a["effective_s"]), a["late_count"],
                a["late_min"], a["overtime_min"], a["overruns"], hm(a["planned_s"])] for a in agg])
    sv.audit(db, admin, "report_export", f"{s} → {e}", f"{len(rows)} lignes ; agent={user_id} ; équipe={team_id}")
    db.commit()
    buf = BytesIO()
    wb.save(buf)
    buf.seek(0)
    return StreamingResponse(buf, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                             headers={"Content-Disposition": f'attachment; filename="presences_{s}_{e}.xlsx"'})
