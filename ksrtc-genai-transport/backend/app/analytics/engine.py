"""Transportation analytics computed with pandas from stored records only.

Metrics describe what is recorded in the dataset (routes, services, timetable rows).
They are NOT passenger demand: the number of services is a supply-side count.
"""
from __future__ import annotations

import json
from dataclasses import dataclass, field

import pandas as pd

from ..services.timeutil import PERIODS

PERIOD_ORDER = ["morning", "afternoon", "evening", "night"]
DISTANCE_BINS = [0, 50, 100, 200, 300, 10_000]
DISTANCE_LABELS = ["Under 50 km", "50–99 km", "100–199 km", "200–299 km", "300 km and above"]
DURATION_BINS = [0, 120, 240, 360, 480, 10_000]
DURATION_LABELS = ["Under 2 h", "2–4 h", "4–6 h", "6–8 h", "8 h and above"]

DEMAND_NOTE = ("Counts of services and timetable rows describe the transport supply recorded in the dataset. "
               "They are not passenger demand, occupancy or ridership.")


def _frame(rows, cols):
    return pd.DataFrame(rows, columns=cols) if rows else pd.DataFrame(columns=cols)


@dataclass
class Data:
    stops: pd.DataFrame
    routes: pd.DataFrame      # code, source, destination, distance_km, is_demo, n_stops
    services: pd.DataFrame    # service_no, route_code, service_type, source, destination, has_fare, is_demo
    schedules: pd.DataFrame   # service_no, route_code, service_type, source, destination, dep_min, duration_min, period
    fares: pd.DataFrame       # service_no, amount_inr
    meta: dict = field(default_factory=dict)
    imports: pd.DataFrame = None


def build_data(stops, routes, services, schedules, fares, meta=None, imports=None):
    sch = _frame(schedules, ["service_no", "route_code", "service_type", "source", "destination", "dep_min", "duration_min"])
    if len(sch):
        sch["dep_min"] = sch["dep_min"].astype(int)
        sch["period"] = sch["dep_min"].map(_period)
    else:
        sch["period"] = pd.Series(dtype=str)
    return Data(
        stops=_frame(stops, ["name", "district", "latitude", "longitude"]),
        routes=_frame(routes, ["code", "source", "destination", "distance_km", "is_demo", "n_stops"]),
        services=_frame(services, ["service_no", "route_code", "service_type", "source", "destination", "has_fare", "is_demo"]),
        schedules=sch, fares=_frame(fares, ["service_no", "amount_inr"]), meta=meta or {},
        imports=_frame(imports or [], ["created_at", "entity", "status", "rows_committed"]))


def _period(minute):
    for name in PERIOD_ORDER:
        a, b = PERIODS[name]
        if (a < b and a <= minute < b) or (a > b and (minute >= a or minute < b)):
            return name
    return "night"


def _json(df):
    return json.loads(df.to_json(orient="records"))


def apply_filters(d: Data, service_type=None, source=None, destination=None, period=None) -> Data:
    sch, svc, rts = d.schedules, d.services, d.routes
    if service_type:
        sch = sch[sch["service_type"].str.lower() == service_type.lower()]
        svc = svc[svc["service_type"].str.lower() == service_type.lower()]
    if source:
        sch, svc, rts = (x[x["source"].str.lower() == source.lower()] for x in (sch, svc, rts))
    if destination:
        sch, svc, rts = (x[x["destination"].str.lower() == destination.lower()] for x in (sch, svc, rts))
    if period:
        sch = sch[sch["period"] == period]
        svc = svc[svc["service_no"].isin(sch["service_no"])]
    if service_type or period:
        rts = rts[rts["code"].isin(svc["route_code"])]
    return Data(d.stops, rts, svc, sch, d.fares, d.meta, d.imports)


def data_source(d: Data):
    return {"dataset": d.meta.get("dataset_name", "Transportation dataset"), "updated_at": d.meta.get("updated_at"),
            "source": d.meta.get("source"), "is_demo": bool(d.meta.get("is_demo", False)), "note": DEMAND_NOTE}


def overview(d: Data) -> dict:
    return {
        "kpis": {
            "total_routes": int(len(d.routes)), "total_services": int(len(d.services)),
            "total_stops": int(len(d.stops)), "total_schedules": int(len(d.schedules)),
            "service_types": int(d.services["service_type"].nunique()) if len(d.services) else 0,
            "services_with_fare": int(d.services["has_fare"].astype(bool).sum()) if len(d.services) else 0,
            "demo_routes": int(d.routes["is_demo"].astype(bool).sum()) if len(d.routes) else 0,
        },
        "updated_at": d.meta.get("updated_at"), "data_source": data_source(d),
    }


def _count(df, col, name="name"):
    if not len(df):
        return []
    out = df.groupby(col).size().reset_index(name="count").rename(columns={col: name})
    return _json(out.sort_values(["count", name], ascending=[False, True]))


def _bins(series, bins, labels):
    series = series.dropna().astype(float)
    counts = pd.cut(series, bins=bins, labels=labels, right=False).value_counts().reindex(labels).fillna(0).astype(int)
    return [{"bucket": k, "count": int(v)} for k, v in counts.items()]


def route_table(d: Data) -> pd.DataFrame:
    if not len(d.routes):
        return pd.DataFrame(columns=["route", "source", "destination", "distance_km", "stops", "services", "schedules"])
    svc = d.services.groupby("route_code").size()
    sch = d.schedules.groupby("route_code").size()
    t = d.routes.rename(columns={"code": "route", "n_stops": "stops"}).copy()
    t["services"] = t["route"].map(svc).fillna(0).astype(int)
    t["schedules"] = t["route"].map(sch).fillna(0).astype(int)
    return t[["route", "source", "destination", "distance_km", "stops", "services", "schedules"]].sort_values(
        ["schedules", "route"], ascending=[False, True])


def routes_report(d: Data) -> dict:
    t = route_table(d)
    dist = d.routes["distance_km"] if len(d.routes) else pd.Series(dtype=float)
    return {
        "by_source": _count(d.routes, "source"), "by_destination": _count(d.routes, "destination"),
        "distance_distribution": _bins(dist, DISTANCE_BINS, DISTANCE_LABELS),
        "routes_without_distance": int(dist.isna().sum()) if len(dist) else 0,
        "most_represented": _json(t.head(10)[["route", "source", "destination", "services", "schedules"]]),
        "table": _json(t), "data_source": data_source(d),
        "metric_note": "Most represented = routes with the most timetable rows in the dataset, not the busiest routes.",
    }


def schedules_report(d: Data) -> dict:
    sch = d.schedules
    by_period = [{"period": p, "count": int((sch["period"] == p).sum()) if len(sch) else 0} for p in PERIOD_ORDER]
    hours = [{"hour": h, "count": int(((sch["dep_min"] // 60) == h).sum()) if len(sch) else 0} for h in range(24)]
    freq = []
    if len(sch):
        g = sch.groupby("route_code").agg(schedules=("service_no", "size"), services=("service_no", "nunique")).reset_index()
        freq = _json(g.rename(columns={"route_code": "route"}).sort_values(["schedules", "route"], ascending=[False, True]))
    types = []
    if len(d.services):
        t = d.services.groupby("service_type").size().rename("services")
        s = sch.groupby("service_type").size().rename("schedules") if len(sch) else pd.Series(dtype=int, name="schedules")
        j = pd.concat([t, s], axis=1).fillna(0).astype(int).reset_index().rename(columns={"index": "service_type"})
        types = _json(j.sort_values("services", ascending=False))
    dur = []
    if len(sch):
        g = sch.groupby("service_type")["duration_min"].agg(["mean", "min", "max"]).round(0).reset_index()
        dur = _json(g.rename(columns={"mean": "avg_min", "min": "min_min", "max": "max_min"}))
    n_routes, n_svc = len(d.routes), len(d.services)
    r_with = int(d.routes["code"].isin(sch["route_code"]).sum()) if n_routes and len(sch) else 0
    s_with = int(d.services["service_no"].isin(sch["service_no"]).sum()) if n_svc and len(sch) else 0
    return {
        "by_period": by_period, "by_hour": hours, "frequency_by_route": freq,
        "duration_distribution": _bins(sch["duration_min"] if len(sch) else pd.Series(dtype=float), DURATION_BINS, DURATION_LABELS),
        "duration_by_type": dur, "service_types": types,
        "coverage": {"routes_total": n_routes, "routes_with_schedules": r_with,
                     "routes_pct": round(100 * r_with / n_routes, 1) if n_routes else 0,
                     "services_total": n_svc, "services_with_schedules": s_with,
                     "services_pct": round(100 * s_with / n_svc, 1) if n_svc else 0,
                     "hours_with_departures": int(sum(1 for h in hours if h["count"]))},
        "data_source": data_source(d),
    }


def history_report(d: Data) -> dict:
    imp = d.imports
    timeline = []
    if len(imp):
        x = imp[imp["status"] == "committed"].copy()
        if len(x):
            x["date"] = pd.to_datetime(x["created_at"]).dt.strftime("%Y-%m-%d")
            timeline = _json(x.groupby("date")["rows_committed"].sum().reset_index().rename(columns={"rows_committed": "records_changed"}))
    return {
        "dataset_change_timeline": timeline,
        "historical_operations_available": False, "passenger_demand_available": False,
        "message": ("No historical operating records or passenger-demand data have been imported, so travel-time trends, "
                    "historical frequency and demand are not shown. The timeline below counts dataset edits only."),
        "data_source": data_source(d),
    }


EXPORTS = {
    "route_table": lambda d: route_table(d),
    "routes_by_source": lambda d: pd.DataFrame(routes_report(d)["by_source"]),
    "routes_by_destination": lambda d: pd.DataFrame(routes_report(d)["by_destination"]),
    "departures_by_period": lambda d: pd.DataFrame(schedules_report(d)["by_period"]),
    "frequency_by_route": lambda d: pd.DataFrame(schedules_report(d)["frequency_by_route"]),
    "service_types": lambda d: pd.DataFrame(schedules_report(d)["service_types"]),
    "duration_distribution": lambda d: pd.DataFrame(schedules_report(d)["duration_distribution"]),
    "distance_distribution": lambda d: pd.DataFrame(routes_report(d)["distance_distribution"]),
}


def export_csv(name: str, d: Data) -> str:
    if name not in EXPORTS:
        raise KeyError(name)
    return EXPORTS[name](d).to_csv(index=False)
