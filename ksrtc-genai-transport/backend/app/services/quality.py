"""Dataset-quality audit over everything currently stored in the database."""
from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from ..models import Fare, Route, Schedule, Service, Stop
from .timeutil import duration_between, parse_days, parse_hhmm


def dataset_quality(db: Session) -> dict:
    stops = list(db.scalars(select(Stop)))
    routes = list(db.scalars(select(Route).options(selectinload(Route.route_stops), selectinload(Route.source), selectinload(Route.destination))))
    services = list(db.scalars(select(Service).options(selectinload(Service.schedules), selectinload(Service.fare), selectinload(Service.route))))
    fares = list(db.scalars(select(Fare)))
    checks = []

    def add(cid, title, severity, items, help_):
        checks.append({"id": cid, "title": title, "severity": severity, "count": len(items), "details": items[:10], "help": help_,
                       "status": "pass" if not items else severity})

    rs_sorted = {r.id: sorted(r.route_stops, key=lambda x: x.sequence) for r in routes}
    add("route_without_stops", "Routes with fewer than two stops", "error",
        [r.code for r in routes if len(rs_sorted[r.id]) < 2], "Add the ordered stop list to the route.")
    add("route_endpoint_mismatch", "Routes whose first or last stop differs from source or destination", "error",
        [r.code for r in routes if len(rs_sorted[r.id]) >= 2 and (rs_sorted[r.id][0].stop_id != r.source_stop_id or rs_sorted[r.id][-1].stop_id != r.destination_stop_id)],
        "The first stop must be the route source and the last stop the destination.")
    add("sequence_gaps", "Routes with gaps in stop sequence numbers", "error",
        [r.code for r in routes if rs_sorted[r.id] and [x.sequence for x in rs_sorted[r.id]] != list(range(1, len(rs_sorted[r.id]) + 1))],
        "Sequence numbers must run 1..n without gaps.")
    bad_mono = []
    for r in routes:
        for attr in ("distance_from_start_km", "offset_minutes"):
            vals = [getattr(x, attr) for x in rs_sorted[r.id] if getattr(x, attr) is not None]
            if any(b < a for a, b in zip(vals, vals[1:])):
                bad_mono.append(f"{r.code} ({attr})")
    add("non_monotonic", "Routes where distance or time decreases along the stop order", "error", bad_mono, "Distances and offsets must not decrease.")
    add("negative_distance", "Negative distances", "error",
        [r.code for r in routes if r.distance_km is not None and r.distance_km < 0] +
        [r.code for r in routes if any((x.distance_from_start_km or 0) < 0 for x in r.route_stops)], "Distances must be zero or more.")
    add("missing_offsets", "Routes without stop time offsets (partial-journey times unavailable)", "warning",
        [r.code for r in routes if rs_sorted[r.id] and any(x.offset_minutes is None for x in rs_sorted[r.id])],
        "Without offsets, only full-route journeys can be timed.")
    bad_sched, mismatch = [], []
    for s in services:
        total = max([x.offset_minutes or 0 for x in s.route.route_stops] or [0])
        for sc in s.schedules:
            dep, arr = parse_hhmm(sc.departure_time), parse_hhmm(sc.arrival_time)
            if dep is None or arr is None or dep == arr or parse_days(sc.operating_days) is None:
                bad_sched.append(f"{s.service_no} {sc.departure_time}")
            elif total and abs(duration_between(dep, arr) - total) > 0.5 * total:
                mismatch.append(f"{s.service_no} {sc.departure_time}")
    add("invalid_schedule", "Timetable rows with invalid times or operating days", "error", bad_sched,
        "Use HH:MM times, different departure and arrival times, and valid day lists.")
    add("duration_mismatch", "Timetable durations differing by more than 50% from the route's stop offsets", "warning", mismatch,
        "Check the arrival time or the route offsets.")
    add("invalid_fare", "Fares that are zero or negative", "error", [f.service.service_no for f in fares if f.amount_inr <= 0], "Fares must be greater than zero.")
    add("service_without_schedule", "Active services with no timetable rows", "warning", [s.service_no for s in services if s.is_active and not s.schedules],
        "Passengers cannot find these services until a schedule is added.")
    names = {}
    for s in stops:
        names.setdefault(s.name.strip().lower(), []).append(s.name)
    add("duplicate_stop_names", "Stops whose names differ only by letter case", "warning", [v[0] for v in names.values() if len(v) > 1], "Merge duplicate stops.")
    used = {x.stop_id for r in routes for x in r.route_stops}
    add("unused_stops", "Stops not used by any route", "info", [s.name for s in stops if s.id not in used], "Unused stops are harmless but add noise to autocomplete.")
    add("missing_coordinates", "Stops without coordinates (not drawn on route maps)", "info", [s.name for s in stops if s.latitude is None or s.longitude is None],
        "Add real latitude/longitude to show the stop on maps.")
    add("service_without_fare", "Services with no fare record", "info", [s.service_no for s in services if s.fare is None], "Fares are optional.")
    add("demo_records", "Records flagged as demonstration data", "info",
        [s.service_no for s in services if s.is_demo][:10] if any(s.is_demo for s in services) else [],
        "Replace demo records with verified data before real use.")
    if checks[-1]["count"]:
        checks[-1]["count"] = sum(1 for s in services if s.is_demo)
    sev = lambda k: sum(1 for c in checks if c["status"] == k)
    records = len(stops) + len(routes) + len(services) + sum(len(s.schedules) for s in services) + len(fares)
    return {"checks": checks, "records_checked": records,
            "summary": {"errors": sev("error"), "warnings": sev("warning"), "info": sev("info"), "passed": sev("pass")}}
