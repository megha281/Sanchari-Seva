"""Loads analytics DataFrames from the database."""
from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import DatasetImport, Fare, Route, Schedule, Service, Stop
from ..services.catalog import dataset_info, get_meta
from ..services.timeutil import duration_between, parse_hhmm
from .engine import Data, build_data


def load_data(db: Session) -> Data:
    stops = list(db.scalars(select(Stop)))
    routes = list(db.scalars(select(Route)))
    rmap = {r.id: r for r in routes}
    smap = {s.id: s for s in db.scalars(select(Service))}
    fares = list(db.scalars(select(Fare)))
    fare_ids = {f.service_id for f in fares}
    r_rows = [{"code": r.code, "source": r.source.name, "destination": r.destination.name, "distance_km": r.distance_km,
               "is_demo": r.is_demo, "n_stops": len(r.route_stops)} for r in routes]
    s_rows = [{"service_no": s.service_no, "route_code": rmap[s.route_id].code, "service_type": s.service_type,
               "source": rmap[s.route_id].source.name, "destination": rmap[s.route_id].destination.name,
               "has_fare": s.id in fare_ids, "is_demo": s.is_demo} for s in smap.values() if s.is_active and s.route_id in rmap]
    sch_rows = []
    for x in db.scalars(select(Schedule)):
        s = smap.get(x.service_id)
        dep, arr = parse_hhmm(x.departure_time), parse_hhmm(x.arrival_time)
        if not s or not s.is_active or dep is None or arr is None or dep == arr:
            continue
        r = rmap[s.route_id]
        sch_rows.append({"service_no": s.service_no, "route_code": r.code, "service_type": s.service_type, "source": r.source.name,
                         "destination": r.destination.name, "dep_min": dep, "duration_min": duration_between(dep, arr)})
    imports = [{"created_at": i.created_at.isoformat(), "entity": i.entity, "status": i.status, "rows_committed": i.rows_committed}
               for i in db.scalars(select(DatasetImport))]
    info = dataset_info(db)
    meta = {"dataset_name": info["dataset_name"], "source": info["source"], "updated_at": info["updated_at"], "is_demo": info["is_demo"]}
    return build_data([{"name": s.name, "district": s.district, "latitude": s.latitude, "longitude": s.longitude} for s in stops],
                      r_rows, s_rows, sch_rows, [{"service_no": smap[f.service_id].service_no, "amount_inr": f.amount_inr}
                                                 for f in fares if f.service_id in smap], meta, imports)
