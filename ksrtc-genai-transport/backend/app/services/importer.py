"""CSV import (preview + atomic commit) and export, built on the validation service."""
from __future__ import annotations

import io
import json
import zipfile

import pandas as pd
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import DatasetImport, Fare, Route, RouteStop, Schedule, Service, Stop
from .catalog import touch_dataset
from .validation import IMPORT_ORDER, SPECS, LookupContext, parse_csv, public_report, validate_frame


def build_context(db: Session) -> LookupContext:
    ctx = LookupContext()
    stops = {s.id: s for s in db.scalars(select(Stop))}
    ctx.stops = {s.name.lower(): s.name for s in stops.values()}
    routes = list(db.scalars(select(Route)))
    ctx.routes = {r.code: {"source": stops[r.source_stop_id].name.lower(), "destination": stops[r.destination_stop_id].name.lower()} for r in routes}
    services = list(db.scalars(select(Service)))
    rcode = {r.id: r.code for r in routes}
    ctx.services = {s.service_no: rcode.get(s.route_id) for s in services}
    sno = {s.id: s.service_no for s in services}
    ctx.existing = {
        "stops": set(ctx.stops), "routes": set(ctx.routes), "services": set(ctx.services),
        "route_stops": {r.code for r in routes if r.route_stops},
        "schedules": {(sno[x.service_id], x.departure_time) for x in db.scalars(select(Schedule)) if x.service_id in sno},
        "fares": {sno[x.service_id] for x in db.scalars(select(Fare)) if x.service_id in sno},
    }
    return ctx


def preview(db: Session, entity: str, content: bytes) -> dict:
    return validate_frame(entity, parse_csv(content), build_context(db))


def _log(db, entity, filename, status, rep, user_id, created=0, updated=0):
    row = DatasetImport(entity=entity, filename=(filename or "upload.csv")[:200], status=status, rows_total=rep["total_rows"],
                        rows_valid=rep["valid_rows"], rows_invalid=rep["error_rows"], rows_created=created, rows_updated=updated,
                        rows_committed=(created + updated) if status == "committed" else 0,
                        errors_json=json.dumps(rep["errors"][:50]), created_by=user_id)
    db.add(row)
    return row


def commit(db: Session, entity: str, content: bytes, filename: str, user_id: int | None) -> dict:
    """Validate, then write all rows in ONE transaction. Rejects the whole file if any row is invalid."""
    rep = preview(db, entity, content)
    if not rep["can_commit"]:
        _log(db, entity, filename, "rejected", rep, user_id)
        db.commit()
        return {"committed": False, "report": public_report(rep)}
    try:
        created, updated = _write(db, entity, rep["records"])
        touch_dataset(db, f"Imported {entity} from {filename or 'upload.csv'}")
        _log(db, entity, filename, "committed", rep, user_id, created, updated)
        db.commit()
    except Exception:
        db.rollback()
        raise
    return {"committed": True, "created": created, "updated": updated, "report": public_report(rep)}


def _write(db: Session, entity: str, recs: list) -> tuple[int, int]:
    created = updated = 0
    stops = {s.name.lower(): s for s in db.scalars(select(Stop))}
    routes = {r.code: r for r in db.scalars(select(Route))}
    services = {s.service_no: s for s in db.scalars(select(Service))}

    def setattrs(obj, **kw):
        for k, v in kw.items():
            if v is not None:
                setattr(obj, k, v)

    if entity == "stops":
        for r in recs:
            obj = stops.get(r["name"].lower())
            if obj is None:
                db.add(Stop(name=r["name"], code=r["code"], latitude=r["latitude"], longitude=r["longitude"],
                            district=r["district"], is_demo=r["is_demo"]))
                created += 1
            else:
                setattrs(obj, code=r["code"], latitude=r["latitude"], longitude=r["longitude"], district=r["district"])
                obj.is_demo = r["is_demo"]
                updated += 1
    elif entity == "routes":
        for r in recs:
            src, dst = stops[r["source"].lower()], stops[r["destination"].lower()]
            obj = routes.get(r["code"])
            if obj is None:
                db.add(Route(code=r["code"], source_stop_id=src.id, destination_stop_id=dst.id, distance_km=r["distance_km"], is_demo=r["is_demo"]))
                created += 1
            else:
                obj.source_stop_id, obj.destination_stop_id, obj.is_demo = src.id, dst.id, r["is_demo"]
                setattrs(obj, distance_km=r["distance_km"])
                updated += 1
    elif entity == "route_stops":
        groups = {}
        for r in recs:
            groups.setdefault(r["route_code"], []).append(r)
        for code, items in groups.items():
            route = routes[code]
            had = bool(route.route_stops)
            route.route_stops.clear()
            db.flush()
            for r in sorted(items, key=lambda x: x["sequence"]):
                route.route_stops.append(RouteStop(stop_id=stops[r["stop_name"].lower()].id, sequence=r["sequence"],
                                                   distance_from_start_km=r["distance_from_start_km"], offset_minutes=r["offset_minutes"]))
            updated += 1 if had else 0
            created += 0 if had else 1
    elif entity == "services":
        for r in recs:
            obj = services.get(r["service_no"])
            if obj is None:
                db.add(Service(service_no=r["service_no"], name=r["name"], route_id=routes[r["route_code"]].id,
                               service_type=r["service_type"], is_demo=r["is_demo"]))
                created += 1
            else:
                obj.name, obj.route_id, obj.service_type, obj.is_demo = r["name"], routes[r["route_code"]].id, r["service_type"], r["is_demo"]
                updated += 1
    elif entity == "schedules":
        existing = {(s.service_id, s.departure_time): s for s in db.scalars(select(Schedule))}
        for r in recs:
            svc = services[r["service_no"]]
            obj = existing.get((svc.id, r["departure_time"]))
            if obj is None:
                db.add(Schedule(service_id=svc.id, departure_time=r["departure_time"], arrival_time=r["arrival_time"], operating_days=r["operating_days"]))
                created += 1
            else:
                obj.arrival_time, obj.operating_days = r["arrival_time"], r["operating_days"]
                updated += 1
    elif entity == "fares":
        existing = {f.service_id: f for f in db.scalars(select(Fare))}
        for r in recs:
            svc = services[r["service_no"]]
            obj = existing.get(svc.id)
            if obj is None:
                db.add(Fare(service_id=svc.id, amount_inr=r["amount_inr"], is_demo=r["is_demo"]))
                created += 1
            else:
                obj.amount_inr, obj.is_demo = r["amount_inr"], r["is_demo"]
                updated += 1
    db.flush()
    return created, updated


def export_frame(db: Session, entity: str) -> pd.DataFrame:
    if entity not in SPECS:
        raise KeyError(entity)
    stops = {s.id: s for s in db.scalars(select(Stop))}
    if entity == "stops":
        rows = [[s.name, s.code, s.latitude, s.longitude, s.district, s.is_demo] for s in stops.values()]
        cols = ["name", "code", "latitude", "longitude", "district", "is_demo"]
    elif entity == "routes":
        rows = [[r.code, stops[r.source_stop_id].name, stops[r.destination_stop_id].name, r.distance_km, r.is_demo] for r in db.scalars(select(Route))]
        cols = ["code", "source", "destination", "distance_km", "is_demo"]
    elif entity == "route_stops":
        rc = {r.id: r.code for r in db.scalars(select(Route))}
        rows = [[rc[x.route_id], stops[x.stop_id].name, x.sequence, x.distance_from_start_km, x.offset_minutes]
                for x in db.scalars(select(RouteStop).order_by(RouteStop.route_id, RouteStop.sequence))]
        cols = ["route_code", "stop_name", "sequence", "distance_from_start_km", "offset_minutes"]
    elif entity == "services":
        rc = {r.id: r.code for r in db.scalars(select(Route))}
        rows = [[s.service_no, s.name, rc[s.route_id], s.service_type, s.is_demo] for s in db.scalars(select(Service))]
        cols = ["service_no", "name", "route_code", "service_type", "is_demo"]
    elif entity == "schedules":
        sn = {s.id: s.service_no for s in db.scalars(select(Service))}
        rows = [[sn[x.service_id], x.departure_time, x.arrival_time, x.operating_days] for x in db.scalars(select(Schedule))]
        cols = ["service_no", "departure_time", "arrival_time", "operating_days"]
    else:
        sn = {s.id: s.service_no for s in db.scalars(select(Service))}
        rows = [[sn[x.service_id], x.amount_inr, x.is_demo] for x in db.scalars(select(Fare))]
        cols = ["service_no", "amount_inr", "is_demo"]
    return pd.DataFrame(rows, columns=cols)


def export_csv(db: Session, entity: str) -> str:
    return export_frame(db, entity).to_csv(index=False)


def export_zip(db: Session) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for e in IMPORT_ORDER:
            z.writestr(f"{e}.csv", export_csv(db, e))
    return buf.getvalue()


def load_directory(db: Session, directory, user_id=None) -> dict:
    """Import a folder of CSV files in dependency order (used by the seed script)."""
    from pathlib import Path
    results = {}
    for entity in IMPORT_ORDER:
        path = Path(directory) / f"{entity}.csv"
        if not path.exists():
            continue
        out = commit(db, entity, path.read_bytes(), path.name, user_id)
        results[entity] = out
        if not out["committed"]:
            raise ValueError(f"{path.name} failed validation: {out['report']['errors'][:3]}")
    return results
