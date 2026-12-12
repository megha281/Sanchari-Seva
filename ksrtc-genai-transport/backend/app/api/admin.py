"""Administrator endpoints. EVERY route here is protected server-side by `require_admin`."""
from __future__ import annotations

import json

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from ..core.security import require_admin
from ..database.session import get_db
from ..models import BookingRequest, DatasetImport, Fare, Route, RouteStop, Schedule, Service, Stop, User
from ..schemas.admin import FareIn, ImportIn, RouteIn, ScheduleIn, ServiceIn, StopIn
from ..services import importer
from ..services.catalog import counts, dataset_info, touch_dataset
from ..services.quality import dataset_quality
from ..services.validation import IMPORT_ORDER, SPECS, public_report
from .common import Page, commit_or_409, paginate
from .transport import ROUTE_OPTS, route_dict, sched_dict, service_dict, stop_dict

router = APIRouter(prefix="/admin", tags=["Administration"], dependencies=[Depends(require_admin)])


def _get(db, model, ident, label):
    obj = db.get(model, ident)
    if obj is None:
        raise HTTPException(404, f"{label} not found.")
    return obj


def _need(db, model, ident, label):
    if db.get(model, ident) is None:
        raise HTTPException(422, f"{label} with id {ident} does not exist.")


@router.get("/overview")
def overview(db: Session = Depends(get_db)):
    imports = db.scalars(select(DatasetImport).order_by(DatasetImport.created_at.desc()).limit(5)).all()
    q = dataset_quality(db)
    return {"dataset": dataset_info(db), "quality": q["summary"], "records_checked": q["records_checked"],
            "recent_imports": [_imp(i) for i in imports]}


@router.get("/booking-requests")
def booking_requests(pg: Page = Depends(), db: Session = Depends(get_db)):
    stmt = select(BookingRequest).order_by(BookingRequest.created_at.desc(), BookingRequest.id.desc())
    return paginate(db, stmt, pg, lambda row: {
        "id": row.id,
        "passenger_name": row.passenger_name,
        "phone": row.phone,
        "source": row.source,
        "destination": row.destination,
        "travel_date": row.travel_date,
        "passenger_count": row.passenger_count,
        "selected_seats": json.loads(row.selected_seats_json),
        "status": row.status,
        "created_at": row.created_at,
    })


# ---- stops ------------------------------------------------------------------
@router.post("/stops", status_code=201)
def create_stop(body: StopIn, db: Session = Depends(get_db)):
    obj = Stop(**body.model_dump())
    db.add(obj)
    touch_dataset(db)
    commit_or_409(db, "A stop with this name already exists.")
    return stop_dict(obj)


@router.put("/stops/{stop_id}")
def update_stop(stop_id: int, body: StopIn, db: Session = Depends(get_db)):
    obj = _get(db, Stop, stop_id, "Stop")
    for k, v in body.model_dump().items():
        setattr(obj, k, v)
    touch_dataset(db)
    commit_or_409(db, "A stop with this name already exists.")
    return stop_dict(obj)


@router.delete("/stops/{stop_id}", status_code=204)
def delete_stop(stop_id: int, db: Session = Depends(get_db)):
    db.delete(_get(db, Stop, stop_id, "Stop"))
    touch_dataset(db)
    commit_or_409(db, "This stop is used by a route and cannot be deleted.")


# ---- routes -----------------------------------------------------------------
def _apply_route(db: Session, route: Route, body: RouteIn):
    _need(db, Stop, body.source_stop_id, "Source stop")
    _need(db, Stop, body.destination_stop_id, "Destination stop")
    if body.stops is None and route.route_stops:
        ordered = sorted(route.route_stops, key=lambda x: x.sequence)
        if ordered[0].stop_id != body.source_stop_id or ordered[-1].stop_id != body.destination_stop_id:
            raise HTTPException(422, "Provide the full stop list when changing a route's source or destination.")
    route.code, route.source_stop_id, route.destination_stop_id = body.code.strip(), body.source_stop_id, body.destination_stop_id
    route.distance_km, route.is_demo = body.distance_km, body.is_demo
    if body.stops is not None:
        for s in body.stops:
            _need(db, Stop, s.stop_id, "Stop")
        route.route_stops.clear()
        db.flush()
        for i, s in enumerate(body.stops, 1):
            route.route_stops.append(RouteStop(stop_id=s.stop_id, sequence=i, distance_from_start_km=s.distance_from_start_km,
                                               offset_minutes=s.offset_minutes))


@router.post("/routes", status_code=201)
def create_route(body: RouteIn, db: Session = Depends(get_db)):
    route = Route(code=body.code, source_stop_id=body.source_stop_id, destination_stop_id=body.destination_stop_id)
    db.add(route)
    _apply_route(db, route, body)
    touch_dataset(db)
    commit_or_409(db, "A route with this code already exists.")
    return route_dict(db.scalar(select(Route).where(Route.id == route.id).options(*ROUTE_OPTS)))


@router.put("/routes/{route_id}")
def update_route(route_id: int, body: RouteIn, db: Session = Depends(get_db)):
    route = db.scalar(select(Route).where(Route.id == route_id).options(selectinload(Route.route_stops)))
    if route is None:
        raise HTTPException(404, "Route not found.")
    _apply_route(db, route, body)
    touch_dataset(db)
    commit_or_409(db, "A route with this code already exists.")
    return route_dict(db.scalar(select(Route).where(Route.id == route_id).options(*ROUTE_OPTS)))


@router.delete("/routes/{route_id}", status_code=204)
def delete_route(route_id: int, db: Session = Depends(get_db)):
    """Deletes the route together with its services, schedules and fares."""
    db.delete(_get(db, Route, route_id, "Route"))
    touch_dataset(db)
    commit_or_409(db)


# ---- services ---------------------------------------------------------------
@router.post("/services", status_code=201)
def create_service(body: ServiceIn, db: Session = Depends(get_db)):
    _need(db, Route, body.route_id, "Route")
    obj = Service(**body.model_dump())
    db.add(obj)
    touch_dataset(db)
    commit_or_409(db, "A service with this number already exists.")
    return service_dict(obj)


@router.put("/services/{service_id}")
def update_service(service_id: int, body: ServiceIn, db: Session = Depends(get_db)):
    obj = _get(db, Service, service_id, "Service")
    _need(db, Route, body.route_id, "Route")
    for k, v in body.model_dump().items():
        setattr(obj, k, v)
    touch_dataset(db)
    commit_or_409(db, "A service with this number already exists.")
    return service_dict(obj)


@router.delete("/services/{service_id}", status_code=204)
def delete_service(service_id: int, db: Session = Depends(get_db)):
    db.delete(_get(db, Service, service_id, "Service"))
    touch_dataset(db)
    commit_or_409(db)


# ---- schedules --------------------------------------------------------------
@router.post("/schedules", status_code=201)
def create_schedule(body: ScheduleIn, db: Session = Depends(get_db)):
    _need(db, Service, body.service_id, "Service")
    obj = Schedule(**body.model_dump())
    db.add(obj)
    touch_dataset(db)
    commit_or_409(db, "This service already has a departure at that time.")
    return sched_dict(obj)


@router.put("/schedules/{schedule_id}")
def update_schedule(schedule_id: int, body: ScheduleIn, db: Session = Depends(get_db)):
    obj = _get(db, Schedule, schedule_id, "Schedule")
    _need(db, Service, body.service_id, "Service")
    for k, v in body.model_dump().items():
        setattr(obj, k, v)
    touch_dataset(db)
    commit_or_409(db, "This service already has a departure at that time.")
    return sched_dict(obj)


@router.delete("/schedules/{schedule_id}", status_code=204)
def delete_schedule(schedule_id: int, db: Session = Depends(get_db)):
    db.delete(_get(db, Schedule, schedule_id, "Schedule"))
    touch_dataset(db)
    commit_or_409(db)


# ---- fares ------------------------------------------------------------------
def _fare_out(f: Fare):
    return {"id": f.id, "service_id": f.service_id, "amount_inr": f.amount_inr, "is_demo": f.is_demo}


@router.post("/fares", status_code=201)
def create_fare(body: FareIn, db: Session = Depends(get_db)):
    _need(db, Service, body.service_id, "Service")
    obj = Fare(**body.model_dump())
    db.add(obj)
    touch_dataset(db)
    commit_or_409(db, "This service already has a fare. Edit the existing fare instead.")
    return _fare_out(obj)


@router.put("/fares/{fare_id}")
def update_fare(fare_id: int, body: FareIn, db: Session = Depends(get_db)):
    obj = _get(db, Fare, fare_id, "Fare")
    _need(db, Service, body.service_id, "Service")
    for k, v in body.model_dump().items():
        setattr(obj, k, v)
    touch_dataset(db)
    commit_or_409(db, "This service already has a fare.")
    return _fare_out(obj)


@router.delete("/fares/{fare_id}", status_code=204)
def delete_fare(fare_id: int, db: Session = Depends(get_db)):
    db.delete(_get(db, Fare, fare_id, "Fare"))
    touch_dataset(db)
    commit_or_409(db)


# ---- import / export ----------------------------------------------------------
def _entity(name: str):
    if name not in SPECS:
        raise HTTPException(422, f"Unknown dataset '{name}'. Choose one of: {', '.join(IMPORT_ORDER)}.")
    return name


def _imp(i: DatasetImport, detail=False):
    out = {"id": i.id, "entity": i.entity, "filename": i.filename, "status": i.status, "rows_total": i.rows_total, "rows_valid": i.rows_valid,
           "rows_invalid": i.rows_invalid, "rows_created": i.rows_created, "rows_updated": i.rows_updated, "created_at": i.created_at,
           "created_by": i.created_by}
    if detail:
        out["errors"] = json.loads(i.errors_json or "[]")
    return out


@router.post("/import/preview")
def import_preview(body: ImportIn, db: Session = Depends(get_db)):
    """Validate a CSV without writing anything."""
    try:
        rep = importer.preview(db, _entity(body.entity), body.content.encode("utf-8"))
    except ValueError as exc:
        raise HTTPException(422, str(exc))
    return public_report(rep)


@router.post("/import/commit")
def import_commit(body: ImportIn, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    """Validate, then import atomically. A file with any invalid row is rejected entirely (HTTP 422 with the report)."""
    try:
        out = importer.commit(db, _entity(body.entity), body.content.encode("utf-8"), body.filename, admin.id)
    except ValueError as exc:
        raise HTTPException(422, str(exc))
    if not out["committed"]:
        raise HTTPException(422, {"message": "The file has invalid rows, so nothing was imported.", "report": out["report"]})
    return out


@router.get("/imports")
def import_history(pg: Page = Depends(), db: Session = Depends(get_db)):
    return paginate(db, select(DatasetImport).order_by(DatasetImport.created_at.desc(), DatasetImport.id.desc()), pg, _imp)


@router.get("/imports/{import_id}")
def import_detail(import_id: int, db: Session = Depends(get_db)):
    return _imp(_get(db, DatasetImport, import_id, "Import"), detail=True)


@router.get("/export/{entity}")
def export_entity(entity: str, db: Session = Depends(get_db)):
    text = importer.export_csv(db, _entity(entity))
    return Response(text, media_type="text/csv", headers={"Content-Disposition": f'attachment; filename="{entity}.csv"'})


@router.get("/export-all")
def export_all(db: Session = Depends(get_db)):
    return Response(importer.export_zip(db), media_type="application/zip", headers={"Content-Disposition": 'attachment; filename="ksrtc-dataset.zip"'})


@router.get("/template/{entity}")
def template(entity: str):
    spec = SPECS[_entity(entity)]
    return Response(",".join(spec["required"] + spec["optional"]) + "\n", media_type="text/csv",
                    headers={"Content-Disposition": f'attachment; filename="{entity}-template.csv"'})


@router.get("/quality")
def quality(db: Session = Depends(get_db)):
    return dataset_quality(db)
