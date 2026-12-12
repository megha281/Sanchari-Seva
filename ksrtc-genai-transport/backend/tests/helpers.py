"""Build a Catalog from CSV files, mirroring services/catalog.py without a database."""
import csv
from pathlib import Path

from app.services.journeys import Catalog, RStop, Sched, Svc
from app.services.timeutil import parse_days, parse_hhmm

DEMO = Path(__file__).resolve().parents[2] / "data" / "demo"


def rows(name, base=DEMO):
    with open(Path(base) / name, newline="", encoding="utf-8-sig") as f:
        return list(csv.DictReader(f))


def catalog_from_csv(base=DEMO):
    stops = {}
    ids = {}
    for i, r in enumerate(rows("stops.csv", base), 1):
        stops[i] = {"name": r["name"], "lat": float(r["latitude"]), "lng": float(r["longitude"])}
        ids[r["name"]] = i
    routes = {r["code"]: (i, r) for i, r in enumerate(rows("routes.csv", base), 1)}
    rs = {}
    for r in rows("route_stops.csv", base):
        rs.setdefault(r["route_code"], []).append(
            RStop(ids[r["stop_name"]], r["stop_name"], int(r["sequence"]), float(r["distance_from_start_km"]), int(r["offset_minutes"])))
    fares = {r["service_no"]: float(r["amount_inr"]) for r in rows("fares.csv", base)}
    scheds = {}
    for n, r in enumerate(rows("schedules.csv", base), 1):
        scheds.setdefault(r["service_no"], []).append(
            Sched(n, parse_hhmm(r["departure_time"]), parse_hhmm(r["arrival_time"]), parse_days(r["operating_days"]), r["operating_days"]))
    svcs = []
    for i, r in enumerate(rows("services.csv", base), 1):
        rid, _ = routes[r["route_code"]]
        svcs.append(Svc(i, r["service_no"], r["name"], r["service_type"], rid, r["route_code"], True,
                        sorted(rs[r["route_code"]], key=lambda s: s.seq), scheds.get(r["service_no"], []), fares.get(r["service_no"])))
    return Catalog(stops, svcs), ids


def analytics_data_from_csv(base=DEMO):
    from app.analytics.engine import build_data
    from app.services.timeutil import duration_between, parse_hhmm
    stops = [{"name": r["name"], "district": r["district"], "latitude": float(r["latitude"]), "longitude": float(r["longitude"])} for r in rows("stops.csv", base)]
    rs = rows("route_stops.csv", base)
    n = {}
    for r in rs:
        n[r["route_code"]] = n.get(r["route_code"], 0) + 1
    routes = [{"code": r["code"], "source": r["source"], "destination": r["destination"], "distance_km": float(r["distance_km"]),
               "is_demo": True, "n_stops": n[r["code"]]} for r in rows("routes.csv", base)]
    fares = rows("fares.csv", base)
    fs = {f["service_no"] for f in fares}
    rmap = {r["code"]: r for r in routes}
    services = [{"service_no": s["service_no"], "route_code": s["route_code"], "service_type": s["service_type"],
                 "source": rmap[s["route_code"]]["source"], "destination": rmap[s["route_code"]]["destination"],
                 "has_fare": s["service_no"] in fs, "is_demo": True} for s in rows("services.csv", base)]
    smap = {s["service_no"]: s for s in services}
    schedules = []
    for r in rows("schedules.csv", base):
        s = smap[r["service_no"]]
        dep, arr = parse_hhmm(r["departure_time"]), parse_hhmm(r["arrival_time"])
        schedules.append({"service_no": s["service_no"], "route_code": s["route_code"], "service_type": s["service_type"],
                          "source": s["source"], "destination": s["destination"], "dep_min": dep, "duration_min": duration_between(dep, arr)})
    return build_data(stops, routes, services, schedules, [{"service_no": f["service_no"], "amount_inr": float(f["amount_inr"])} for f in fares],
                      meta={"is_demo": True, "updated_at": None})
