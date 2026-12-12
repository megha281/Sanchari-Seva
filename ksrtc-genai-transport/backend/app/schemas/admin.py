from typing import Optional

from pydantic import BaseModel, Field, field_validator, model_validator

from ..services.timeutil import parse_days, parse_hhmm


class StopIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    code: Optional[str] = Field(default=None, max_length=20)
    latitude: Optional[float] = Field(default=None, ge=-90, le=90)
    longitude: Optional[float] = Field(default=None, ge=-180, le=180)
    district: Optional[str] = Field(default=None, max_length=80)
    is_demo: bool = False

    @field_validator("name")
    @classmethod
    def _n(cls, v):
        v = v.strip()
        if not v:
            raise ValueError("Name is required.")
        return v

    @model_validator(mode="after")
    def _coords(self):
        if (self.latitude is None) != (self.longitude is None):
            raise ValueError("Provide both latitude and longitude, or neither.")
        return self


class RouteStopIn(BaseModel):
    stop_id: int
    distance_from_start_km: Optional[float] = Field(default=None, ge=0)
    offset_minutes: Optional[int] = Field(default=None, ge=0)


class RouteIn(BaseModel):
    code: str = Field(min_length=1, max_length=40)
    source_stop_id: int
    destination_stop_id: int
    distance_km: Optional[float] = Field(default=None, ge=0)
    is_demo: bool = False
    stops: Optional[list[RouteStopIn]] = None

    @model_validator(mode="after")
    def _check(self):
        if self.source_stop_id == self.destination_stop_id:
            raise ValueError("Source and destination must be different stops.")
        if self.stops is not None:
            ids = [s.stop_id for s in self.stops]
            if len(ids) < 2:
                raise ValueError("A route needs at least two stops.")
            if len(set(ids)) != len(ids):
                raise ValueError("A stop cannot appear twice on one route.")
            if ids[0] != self.source_stop_id or ids[-1] != self.destination_stop_id:
                raise ValueError("The first stop must be the route source and the last stop the destination.")
            for attr, label in (("distance_from_start_km", "Distance"), ("offset_minutes", "Time offset")):
                vals = [getattr(s, attr) for s in self.stops if getattr(s, attr) is not None]
                if any(b < a for a, b in zip(vals, vals[1:])):
                    raise ValueError(f"{label} must not decrease along the route.")
        return self


class ServiceIn(BaseModel):
    service_no: str = Field(min_length=1, max_length=60)
    name: str = Field(min_length=1, max_length=160)
    route_id: int
    service_type: str = Field(min_length=1, max_length=40)
    is_active: bool = True
    is_demo: bool = False


class ScheduleIn(BaseModel):
    service_id: int
    departure_time: str
    arrival_time: str
    operating_days: str = "Daily"

    @model_validator(mode="after")
    def _check(self):
        d, a = parse_hhmm(self.departure_time), parse_hhmm(self.arrival_time)
        if d is None or a is None:
            raise ValueError("Times must be in HH:MM (24-hour) format.")
        if d == a:
            raise ValueError("Arrival time must differ from departure time.")
        if parse_days(self.operating_days) is None:
            raise ValueError("Operating days must be 'Daily' or a comma list such as Mon,Tue,Wed.")
        self.departure_time = f"{d // 60:02d}:{d % 60:02d}"
        self.arrival_time = f"{a // 60:02d}:{a % 60:02d}"
        return self


class FareIn(BaseModel):
    service_id: int
    amount_inr: float = Field(gt=0, le=100000)
    is_demo: bool = False


class ImportIn(BaseModel):
    entity: str
    filename: str = Field(default="upload.csv", max_length=200)
    content: str = Field(min_length=1, max_length=6_000_000)
