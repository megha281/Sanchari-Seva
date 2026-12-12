"""Public transportation endpoints (no sign-in required)."""
from __future__ import annotations

from collections import defaultdict

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, aliased, selectinload

from ..database.session import get_db
from ..models import Fare, Route, RouteStop, Schedule, Service, Stop
from ..services.catalog import dataset_info, load_catalog
from ..services.journeys import ALIASES, norm
from ..services.timeutil import PERIOD_LABELS, duration_between, fmt_duration, parse_hhmm, period_of
from .common import Page, paginate, paginate_list, parse_query

router = APIRouter(tags=["Transportation"])


def sched_dict(sc: Schedule):
    d, a = parse_hhmm(sc.departure_time), parse_hhmm(sc.arrival_time)
    dur = duration_between(d, a) if d is not None and a is not None else None
    return {"id": sc.id, "departure_time": sc.departure_time, "arrival_time": sc.arrival_time, "duration_min": dur,
            "duration_label": fmt_duration(dur) if dur else None, "operating_days": sc.operating_days,
            "period": period_of(d) if d is not None else None}


def service_dict(s: Service, with_schedules=True):
    out = {"id": s.id, "service_no": s.service_no, "name": s.name, "service_type": s.service_type, "route_id": s.route_id,
           "route_code": s.route.code, "source": s.route.source.name, "destination": s.route.destination.name,
           "is_active": s.is_active, "is_demo": s.is_demo, "fare_inr": s.fare.amount_inr if s.fare else None}
    if with_schedules:
        out["schedules"] = [sched_dict(x) for x in s.schedules]
    return out


def stop_dict(s: Stop):
    return {"id": s.id, "name": s.name, "code": s.code, "latitude": s.latitude, "longitude": s.longitude, "district": s.district, "is_demo": s.is_demo}


def route_dict(r: Route):
    return {"id": r.id, "code": r.code, "source": r.source.name, "destination": r.destination.name, "source_stop_id": r.source_stop_id,
            "destination_stop_id": r.destination_stop_id, "distance_km": r.distance_km, "is_demo": r.is_demo,
            "stop_count": len(r.route_stops), "service_count": len(r.services)}


ROUTE_OPTS = (selectinload(Route.source), selectinload(Route.destination), selectinload(Route.route_stops), selectinload(Route.services))


@router.get("/meta")
def meta(db: Session = Depends(get_db)):
    from .ai import get_assistant
    info = dataset_info(db)
    routes = db.scalars(select(Route).options(selectinload(Route.source), selectinload(Route.destination),
                                              selectinload(Route.services).selectinload(Service.schedules))).all()
    dest = defaultdict(lambda: {"routes": 0, "schedules": 0})
    feats = []
    for r in routes:
        n = sum(len(s.schedules) for s in r.services)
        dest[r.destination.name]["routes"] += 1
        dest[r.destination.name]["schedules"] += n
        feats.append({"id": r.id, "code": r.code, "source": r.source.name, "destination": r.destination.name,
                      "distance_km": r.distance_km, "services": len(r.services), "schedules": n, "is_demo": r.is_demo})
    popular = sorted(({"name": k, **v} for k, v in dest.items()), key=lambda x: (-x["schedules"], x["name"]))[:6]
    feats.sort(key=lambda x: (-x["schedules"], x["code"]))
    return {**info, "popular_destinations": popular, "featured_routes": feats[:4],
            "gemini": {"configured": get_assistant().gemini.configured},
            "periods": PERIOD_LABELS,
            "demo_notice": "Demo records are illustrative and are not verified current KSRTC operating information." if info["is_demo"] else None}


@router.get("/stops/suggest")
def suggest(q: str = Query("", max_length=60), limit: int = Query(8, ge=1, le=20), db: Session = Depends(get_db)):
    t = norm(q)
    t = ALIASES.get(t, t)
    stmt = select(Stop)
    if t:
        stmt = stmt.where(func.lower(Stop.name).like(f"%{t}%"))
    rows = db.scalars(stmt.order_by(Stop.name)).all()
    rows.sort(key=lambda s: (not s.name.lower().startswith(t), s.name))
    return {"items": [{"id": s.id, "name": s.name, "district": s.district} for s in rows[:limit]]}


@router.get("/stops")
def list_stops(q: str | None = None, district: str | None = None, sort: str = "name", pg: Page = Depends(), db: Session = Depends(get_db)):
    stmt = select(Stop)
    if q:
        stmt = stmt.where(or_(Stop.name.ilike(f"%{q}%"), Stop.code.ilike(f"%{q}%")))
    if district:
        stmt = stmt.where(Stop.district == district)
    stmt = stmt.order_by({"district": Stop.district, "name": Stop.name}.get(sort, Stop.name), Stop.name)
    return paginate(db, stmt, pg, stop_dict)


@router.get("/routes")
def list_routes(q: str | None = None, source: str | None = None, destination: str | None = None, sort: str = "code",
                pg: Page = Depends(), db: Session = Depends(get_db)):
    S, D = aliased(Stop), aliased(Stop)
    stmt = select(Route).join(S, Route.source_stop_id == S.id).join(D, Route.destination_stop_id == D.id).options(*ROUTE_OPTS)
    if q:
        stmt = stmt.where(or_(Route.code.ilike(f"%{q}%"), S.name.ilike(f"%{q}%"), D.name.ilike(f"%{q}%")))
    if source:
        stmt = stmt.where(func.lower(S.name) == source.lower())
    if destination:
        stmt = stmt.where(func.lower(D.name) == destination.lower())
    order = {"code": Route.code, "distance": Route.distance_km, "source": S.name, "destination": D.name}.get(sort, Route.code)
    return paginate(db, stmt.order_by(order, Route.code), pg, route_dict)


@router.get("/routes/{route_id}")
def route_detail(route_id: int, db: Session = Depends(get_db)):
    r = db.scalar(select(Route).where(Route.id == route_id).options(
        *ROUTE_OPTS, selectinload(Route.route_stops).selectinload(RouteStop.stop),
        selectinload(Route.services).selectinload(Service.schedules), selectinload(Route.services).selectinload(Service.fare)))
    if r is None:
        raise HTTPException(404, "Route not found.")
    stops = [{"sequence": x.sequence, "stop_id": x.stop_id, "name": x.stop.name, "latitude": x.stop.latitude, "longitude": x.stop.longitude,
              "distance_from_start_km": x.distance_from_start_km, "offset_minutes": x.offset_minutes} for x in r.route_stops]
    cat = load_catalog(db)
    journeys, _ = cat.plan(r.source_stop_id, r.destination_stop_id, preference="fastest", direct_only=False, limit=60)
    seen, alts = set(), []
    for j in journeys:
        codes = tuple(l["route_code"] for l in j["legs"])
        if r.code in codes or codes in seen:
            continue
        seen.add(codes)
        alts.append(j)
    return {**route_dict(r), "stops": stops, "services": [service_dict(s) for s in r.services if s.is_active],
            "alternatives": alts[:4], "map_available": bool(stops) and all(s["latitude"] is not None for s in stops),
            "alternatives_note": "Alternatives are other direct services or single-transfer combinations found in the dataset; connections are not guaranteed."}


@router.get("/service-types")
def service_types(db: Session = Depends(get_db)):
    rows = db.execute(select(Service.service_type, func.count()).group_by(Service.service_type).order_by(Service.service_type)).all()
    return {"items": [{"name": n, "services": c} for n, c in rows]}


@router.get("/services")
def list_services(q: str | None = None, service_type: str | None = None, route: str | None = None, sort: str = "service_no",
                  pg: Page = Depends(), db: Session = Depends(get_db)):
    stmt = select(Service).join(Route).options(selectinload(Service.route).selectinload(Route.source),
                                               selectinload(Service.route).selectinload(Route.destination),
                                               selectinload(Service.schedules), selectinload(Service.fare))
    if q:
        stmt = stmt.where(or_(Service.service_no.ilike(f"%{q}%"), Service.name.ilike(f"%{q}%")))
    if service_type:
        stmt = stmt.where(func.lower(Service.service_type) == service_type.lower())
    if route:
        stmt = stmt.where(Route.code == route)
    order = {"service_no": Service.service_no, "type": Service.service_type, "name": Service.name}.get(sort, Service.service_no)
    return paginate(db, stmt.order_by(order, Service.service_no), pg, service_dict)


@router.get("/schedules")
def list_schedules(q: str | None = None, service_type: str | None = None, route: str | None = None, period: str | None = None,
                   sort: str = "departure", pg: Page = Depends(), db: Session = Depends(get_db)):
    stmt = select(Schedule).join(Service).join(Route).options(selectinload(Schedule.service).selectinload(Service.route).selectinload(Route.source),
                                                              selectinload(Schedule.service).selectinload(Service.route).selectinload(Route.destination))
    if q:
        stmt = stmt.where(or_(Service.service_no.ilike(f"%{q}%"), Service.name.ilike(f"%{q}%")))
    if service_type:
        stmt = stmt.where(func.lower(Service.service_type) == service_type.lower())
    if route:
        stmt = stmt.where(Route.code == route)
    rows = []
    for sc in db.scalars(stmt).all():
        d = sched_dict(sc)
        if period and d["period"] != period:
            continue
        rows.append({**d, "service_id": sc.service_id, "service_no": sc.service.service_no, "service_type": sc.service.service_type, "route_code": sc.service.route.code,
                     "source": sc.service.route.source.name, "destination": sc.service.route.destination.name})
    keys = {"departure": lambda x: (x["departure_time"], x["service_no"]), "duration": lambda x: (x["duration_min"] or 0, x["service_no"]),
            "service": lambda x: (x["service_no"], x["departure_time"])}
    rows.sort(key=keys.get(sort, keys["departure"]))
    return paginate_list(rows, pg)


@router.get("/fares")
def list_fares(q: str | None = None, sort: str = "service", pg: Page = Depends(), db: Session = Depends(get_db)):
    stmt = select(Fare).join(Service).options(selectinload(Fare.service).selectinload(Service.route).selectinload(Route.source),
                                              selectinload(Fare.service).selectinload(Service.route).selectinload(Route.destination))
    if q:
        stmt = stmt.where(or_(Service.service_no.ilike(f"%{q}%"), Service.name.ilike(f"%{q}%")))
    order = {"amount": Fare.amount_inr, "service": Service.service_no}.get(sort, Service.service_no)
    return paginate(db, stmt.order_by(order, Service.service_no), pg, lambda f: {
        "id": f.id, "service_id": f.service_id, "service_no": f.service.service_no, "service_type": f.service.service_type, "route_code": f.service.route.code,
        "source": f.service.route.source.name, "destination": f.service.route.destination.name, "amount_inr": f.amount_inr,
        "scope": "Full route", "is_demo": f.is_demo})


@router.get("/search")
def search(source: str = Query(..., max_length=120), destination: str = Query(..., max_length=120), date: str | None = None,
           period: str | None = None, after: str | None = None, service_type: str | None = None, direct_only: bool = True,
           max_duration: int | None = Query(None, ge=10, le=3000), sort: str = Query("departure", pattern="^(departure|duration|fare)$"),
           pg: Page = Depends(), db: Session = Depends(get_db)):
    """Search services between two stops using stored route, stop and timetable records."""
    cat = load_catalog(db)
    src, dst, weekday, after_min = parse_query(cat, source, destination, date, period, after)
    legs = cat.search(src, dst, weekday, period, after_min, service_type, max_duration, sort)
    connections = []
    if not direct_only:
        journeys, _ = cat.plan(src, dst, weekday, period, after_min, "fastest", False, max_duration, service_type, 30)
        connections = [j for j in journeys if j["transfers"] > 0][:5]
    info = dataset_info(db)
    page = paginate_list([l.to_dict() for l in legs], pg)
    return {**page, "query": {"source": cat.stops[src]["name"], "destination": cat.stops[dst]["name"], "date": date, "period": period,
                              "after": after, "service_type": service_type, "direct_only": direct_only},
            "connections": connections, "dataset": {"is_demo": info["is_demo"], "updated_at": info["updated_at"], "source": info["source"]}}
