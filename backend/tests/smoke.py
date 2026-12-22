"""Test de bout en bout (SQLite) : python tests/smoke.py"""
import os, sys, tempfile
os.environ["DATABASE_URL"] = f"sqlite:///{tempfile.mkdtemp()}/t.db"
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from fastapi.testclient import TestClient
from app.main import app
from openpyxl import load_workbook
import io

with TestClient(app) as c:
    def ok(r, code=200):
        assert r.status_code == code, (r.status_code, r.text)
        return r
    adm = ok(c.post("/api/auth/login", json={"username": "admin", "password": "Admin@2024!"})).json()
    H = {"Authorization": "Bearer " + adm["token"]}
    ok(c.post("/api/auth/login", json={"username": "admin", "password": "x"}), 401)
    team = ok(c.post("/api/teams", json={"name": "Support"}, headers=H), 201).json()
    for k in ("morning", "lunch", "afternoon"):
        ok(c.put(f"/api/break-config/{k}", json={"label": k, "minutes": 20, "window_start": "00:00", "window_end": "23:59"}, headers=H))
    ag = ok(c.post("/api/users", json={"username": "Sara", "password": "motdepasse1", "first_name": "Sara", "last_name": "B",
            "role": "agent", "team_id": team["id"], "manager_id": 1, "work_days": [1,2,3,4,5,6,7], "shift_start": "00:00", "shift_end": "23:00"}, headers=H), 201).json()
    A = {"Authorization": "Bearer " + ok(c.post("/api/auth/login", json={"username": "sara", "password": "motdepasse1"})).json()["token"]}
    s = ok(c.post("/api/breaks/request", json={"kind": "morning"}, headers=A), 400)  # pas encore pointé
    ok(c.post("/api/attendance/check-in", headers=A))
    ok(c.post("/api/attendance/check-in", headers=A), 400)
    st = ok(c.post("/api/breaks/request", json={"kind": "morning"}, headers=A)).json()
    bid = next(i for i in st["items"] if i["kind"] == "morning")["request"]["id"]
    ok(c.post(f"/api/breaks/{bid}/start", headers=A), 400)  # pas acceptée
    d = ok(c.get("/api/dashboard", headers=H)).json()
    assert d["kpis"]["pending"] == 1 and d["kpis"]["present"] == 1, d["kpis"]
    ok(c.post(f"/api/breaks/{bid}/decide", json={"accept": True}, headers=A), 403)
    ok(c.post(f"/api/breaks/{bid}/decide", json={"accept": True}, headers=H))
    ok(c.post(f"/api/breaks/{bid}/start", headers=A))
    ok(c.post("/api/attendance/check-out", headers=A), 400)  # pause en cours
    assert ok(c.get("/api/dashboard", headers=H)).json()["kpis"]["on_break"] == 1
    ok(c.post(f"/api/breaks/{bid}/end", headers=A))
    ok(c.post("/api/attendance/check-out", headers=A))
    r = ok(c.get("/api/attendance", headers=H)).json()
    assert len(r) == 1 and r[0]["breaks"]["morning"]["end"]
    x = ok(c.get("/api/reports/export?mode=month", headers=H))
    wb = load_workbook(io.BytesIO(x.content)); print(wb.sheetnames, [c.value for c in wb["Pointages"][2]][:8])
    ok(c.get("/api/reports/export?mode=month", headers=A), 403)
    ok(c.get("/api/stats?group=agent", headers=H)); ok(c.get("/api/calendar?month=2026-12", headers=H))
    ok(c.get("/api/audit", headers=H)); ok(c.get("/api/logs", headers=H)); ok(c.get("/api/notifications", headers=H))
    ok(c.post("/api/auth/logout", headers=A)); ok(c.get("/api/auth/me", headers=A), 401)
    print("TOUS LES TESTS PASSENT")
