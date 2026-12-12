"""Bridge between SQLAlchemy records and the pure in-memory journey Catalog; dataset metadata helpers."""
from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from ..models import DatasetMeta, Fare, Route, RouteStop, Schedule, Service, Stop
from .journeys import Catalog, RStop, Sched, Svc
from .timeutil import parse_days, parse_hhmm

DEFAULT_SOURCE = "Illustrative demo dataset. Not verified KSRTC operating information."


def load_catalog(db: Session) -> Catalog:
    stops = {s.id: {"name": s.name, "lat": s.latitude, "lng": s.longitude} for s in db.scalars(select(Stop))}
    q = (select(Service).where(Service.is_active.is_(True))
         .options(selectinload(Service.route).selectinload(Route.route_stops).selectinload(RouteStop.stop),
                  selectinload(Service.schedules), selectinload(Service.fare)))
    services = []
    for s in db.scalars(q):
        rs = [RStop(x.stop_id, x.stop.name, x.sequence, x.distance_from_start_km, x.offset_minutes) for x in s.route.route_stops]
        if len(rs) < 2:
            continue
        scheds = []
        for sc in s.schedules:
            dep, arr, days = parse_hhmm(sc.departure_time), parse_hhmm(sc.arrival_time), parse_days(sc.operating_days)
            if dep is None or arr is None or days is None:
                continue  # invalid stored record: never surfaced to passengers
            scheds.append(Sched(sc.id, dep, arr, days, sc.operating_days))
        services.append(Svc(s.id, s.service_no, s.name, s.service_type, s.route_id, s.route.code, bool(s.is_demo or s.route.is_demo),
                            rs, scheds, s.fare.amount_inr if s.fare else None))
    return Catalog(stops, services)


def get_meta(db: Session, key: str, default: str | None = None):
    row = db.get(DatasetMeta, key)
    return row.value if row else default


def set_meta(db: Session, key: str, value: str):
    row = db.get(DatasetMeta, key)
    if row:
        row.value = value
    else:
        db.add(DatasetMeta(key=key, value=value))


def touch_dataset(db: Session, source: str | None = None):
    """Record that the dataset changed. Call inside the same transaction as the change."""
    set_meta(db, "updated_at", datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"))
    if source:
        set_meta(db, "source", source)


def counts(db: Session) -> dict:
    n = lambda m: db.scalar(select(func.count()).select_from(m)) or 0
    return {"routes": n(Route), "services": n(Service), "stops": n(Stop), "schedules": n(Schedule), "fares": n(Fare)}


def dataset_info(db: Session) -> dict:
    demo = (db.scalar(select(func.count()).select_from(Route).where(Route.is_demo.is_(True))) or 0) + \
           (db.scalar(select(func.count()).select_from(Service).where(Service.is_demo.is_(True))) or 0)
    return {"dataset_name": get_meta(db, "dataset_name", "KSRTC transportation dataset"),
            "source": get_meta(db, "source", DEFAULT_SOURCE), "updated_at": get_meta(db, "updated_at"),
            "is_demo": demo > 0, "counts": counts(db)}
