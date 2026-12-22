from datetime import date, datetime, time
from typing import Literal

from pydantic import BaseModel, Field, field_validator


class LoginIn(BaseModel):
    username: str = Field(min_length=1, max_length=50)
    password: str = Field(min_length=1, max_length=200)


class PasswordIn(BaseModel):
    current_password: str
    new_password: str = Field(min_length=8, max_length=72)


class UserIn(BaseModel):
    username: str = Field(pattern=r"^[A-Za-z0-9._-]{3,32}$")
    password: str | None = Field(default=None, min_length=8, max_length=72)
    first_name: str = Field(min_length=1, max_length=100)
    last_name: str = Field(min_length=1, max_length=100)
    role: Literal["admin", "manager", "agent"] = "agent"
    team_id: int | None = None
    manager_id: int | None = None
    hire_date: date | None = None
    shift_start: time = time(8, 0)
    shift_end: time = time(17, 0)
    work_days: list[int] = [1, 2, 3, 4, 5]
    can_decide_breaks: bool = False
    active: bool = True

    @field_validator("work_days")
    @classmethod
    def _days(cls, v):
        v = sorted(set(v))
        if not v or any(d < 1 or d > 7 for d in v):
            raise ValueError("Jours de travail invalides")
        return v


class TeamIn(BaseModel):
    name: str = Field(min_length=2, max_length=100)


class BreakReqIn(BaseModel):
    kind: str


class DecideIn(BaseModel):
    accept: bool


class AttendanceEdit(BaseModel):
    check_in: datetime
    check_out: datetime | None = None
    reason: str = Field(min_length=3, max_length=300)


class BreakCfgIn(BaseModel):
    label: str = Field(min_length=2, max_length=60)
    minutes: int = Field(ge=1, le=240)
    window_start: time
    window_end: time


class HolidayIn(BaseModel):
    day: date
    label: str = Field(min_length=2, max_length=100)


class LeaveIn(BaseModel):
    user_id: int
    start_day: date
    end_day: date
    reason: str = Field(default="", max_length=200)


def hhmm(t: time) -> str:
    return t.strftime("%H:%M")


def user_out(u) -> dict:
    return {
        "id": u.id, "username": u.username, "first_name": u.first_name, "last_name": u.last_name,
        "role": u.role, "team_id": u.team_id, "team_name": u.team.name if u.team else None,
        "manager_id": u.manager_id, "hire_date": u.hire_date,
        "shift_start": hhmm(u.shift_start), "shift_end": hhmm(u.shift_end),
        "work_days": [int(x) for x in u.work_days.split(",") if x],
        "active": u.active, "can_decide_breaks": u.can_decide_breaks,
    }
