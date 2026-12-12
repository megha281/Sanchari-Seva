"""Data-quality validation for CSV imports. Pure pandas/Python (no database access).

`validate_frame` checks a parsed CSV against a `LookupContext` snapshot of the database and
returns a report plus cleaned records. Nothing here writes to the database.
"""
from __future__ import annotations

import csv
import io
import math
from dataclasses import dataclass, field

import pandas as pd

from .timeutil import duration_between, parse_days, parse_hhmm

MAX_ROWS = 20000

SPECS = {
    "stops": {"required": ["name"], "optional": ["code", "latitude", "longitude", "district", "is_demo"]},
    "routes": {"required": ["code", "source", "destination"], "optional": ["distance_km", "is_demo"]},
    "route_stops": {"required": ["route_code", "stop_name", "sequence"],
                    "optional": ["distance_from_start_km", "offset_minutes"]},
    "services": {"required": ["service_no", "route_code", "service_type"], "optional": ["name", "is_demo"]},
    "schedules": {"required": ["service_no", "departure_time", "arrival_time"], "optional": ["operating_days"]},
    "fares": {"required": ["service_no", "amount_inr"], "optional": ["is_demo"]},
}
IMPORT_ORDER = ["stops", "routes", "route_stops", "services", "schedules", "fares"]


@dataclass
class LookupContext:
    """Snapshot of existing database keys used to check references."""
    stops: dict = field(default_factory=dict)      # lower name -> display name
    routes: dict = field(default_factory=dict)     # code -> {"source": lower, "destination": lower}
    services: dict = field(default_factory=dict)   # service_no -> route_code
    existing: dict = field(default_factory=dict)   # entity -> set of natural keys


def parse_csv(content: bytes) -> pd.DataFrame:
    if len(content) > 5 * 1024 * 1024:
        raise ValueError("File is larger than 5 MB.")
    try:
        reader = csv.reader(io.StringIO(content.decode("utf-8-sig"), newline=""), strict=True)
        header = next((row for row in reader if row), None)
        if header is not None:
            for row in reader:
                if row and len(row) > len(header):
                    raise csv.Error(
                        f"CSV row {reader.line_num} has {len(row)} fields; expected at most {len(header)}."
                    )
        df = pd.read_csv(io.BytesIO(content), dtype=str, keep_default_na=False, encoding="utf-8-sig", skipinitialspace=True)
    except (csv.Error, UnicodeDecodeError) as exc:
        raise ValueError(f"Could not read the file as valid CSV: {exc}") from exc
    except Exception as exc:  # pandas raises several error types
        raise ValueError(f"Could not read the file as CSV: {exc}") from exc
    df.columns = [str(c).strip().lower() for c in df.columns]
    if len(df) > MAX_ROWS:
        raise ValueError(f"File has {len(df)} rows; the limit is {MAX_ROWS}.")
    return df


def _s(v):
    return "" if v is None else str(v).strip()


def _num(v):
    """Parse a float or return (None, error_text)."""
    t = _s(v)
    if t == "":
        return None, None
    try:
        f = float(t)
    except ValueError:
        return None, f"'{t}' is not a number"
    if math.isnan(f) or math.isinf(f):
        return None, f"'{t}' is not a valid number"
    return f, None


def _bool(v):
    return _s(v).lower() in ("1", "true", "yes", "y")


def _key(entity, r):
    if entity == "stops":
        return r["name"].lower()
    if entity == "route_stops":
        return (r["route_code"], r["sequence"])
    if entity == "schedules":
        return (r["service_no"], r["departure_time"])
    if entity in ("routes",):
        return r["code"]
    return r["service_no"]


def validate_frame(entity: str, df: pd.DataFrame, ctx: LookupContext) -> dict:
    if entity not in SPECS:
        raise ValueError(f"Unknown dataset '{entity}'. Choose one of: {', '.join(SPECS)}.")
    spec = SPECS[entity]
    errors, warnings, records = [], [], []
    missing = [c for c in spec["required"] if c not in df.columns]
    unknown = [c for c in df.columns if c not in spec["required"] + spec["optional"]]
    if unknown:
        warnings.append({"row": None, "field": ", ".join(unknown), "message": "Unrecognised columns are ignored."})
    report = {"entity": entity, "total_rows": int(len(df)), "valid_rows": 0, "error_rows": 0, "duplicate_rows": 0,
              "will_create": 0, "will_update": 0, "errors": errors, "warnings": warnings,
              "missing_columns": missing, "can_commit": False, "records": records, "sample": []}
    if missing:
        errors.append({"row": 1, "field": ", ".join(missing), "message": f"Required column(s) missing: {', '.join(missing)}."})
        report["error_rows"] = report["total_rows"]
        return _finish(report)
    if len(df) == 0:
        errors.append({"row": 1, "field": None, "message": "The file contains no data rows."})
        return _finish(report)

    seen = {}
    seen_rs_stop = {}
    bad_rows = set()
    dup_rows = set()

    def err(row, fld, msg):
        errors.append({"row": row, "field": fld, "message": msg})
        bad_rows.add(row)

    for idx, raw in enumerate(df.to_dict("records")):
        row = idx + 2  # header is line 1
        r = {c: _s(raw.get(c)) for c in spec["required"] + spec["optional"] if c in raw}
        for c in spec["required"]:
            if r.get(c, "") == "":
                err(row, c, f"'{c}' is required.")
        if any(e["row"] == row for e in errors):
            continue
        rec = {"_row": row}
        v = getattr(_Rules, entity)(r, rec, ctx, lambda f, m, row=row: err(row, f, m))
        key = _key(entity, {**r, **rec}) if entity != "route_stops" else (r["route_code"], r["sequence"])
        if key in seen:
            dup_rows.add(row)
            err(row, None, f"Duplicate record: same key as row {seen[key]}.")
            continue
        seen[key] = row
        if entity == "route_stops":
            k2 = (r["route_code"], r["stop_name"].lower())
            if k2 in seen_rs_stop:
                err(row, "stop_name", f"Stop '{r['stop_name']}' appears twice on route {r['route_code']} (row {seen_rs_stop[k2]}).")
                continue
            seen_rs_stop[k2] = row
        if row not in bad_rows:
            records.append(rec)

    if entity == "route_stops":
        _check_route_stop_groups(records, ctx, err)
    ex = ctx.existing.get(entity, set())
    keyfn = {"stops": lambda x: x["name"].lower(), "routes": lambda x: x["code"],
             "route_stops": lambda x: x["route_code"], "services": lambda x: x["service_no"],
             "schedules": lambda x: (x["service_no"], x["departure_time"]), "fares": lambda x: x["service_no"]}[entity]
    good = [x for x in records if x["_row"] not in bad_rows]
    if entity == "route_stops":
        routes_in_file = {x["route_code"] for x in good}
        report["will_update"] = len(routes_in_file & ex)
        report["will_create"] = len(routes_in_file - ex)
        if routes_in_file & ex:
            warnings.append({"row": None, "field": "route_code",
                             "message": f"{len(routes_in_file & ex)} route(s) already have stops; their stop lists will be replaced."})
    else:
        report["will_update"] = sum(1 for x in good if keyfn(x) in ex)
        report["will_create"] = len(good) - report["will_update"]
        if report["will_update"]:
            warnings.append({"row": None, "field": None, "message": f"{report['will_update']} record(s) already exist and will be updated."})
    report["records"] = good
    report["error_rows"] = len(bad_rows)
    report["valid_rows"] = report["total_rows"] - len(bad_rows)
    report["duplicate_rows"] = len(dup_rows)
    report["sample"] = [{k: v for k, v in x.items() if not k.startswith("_")} for x in good[:8]]
    return _finish(report)


def _finish(report):
    report["errors"].sort(key=lambda e: (e["row"] is None, e["row"] or 0))
    report["error_count"] = len(report["errors"])
    report["errors"] = report["errors"][:200]
    report["can_commit"] = report["error_count"] == 0 and report["total_rows"] > 0 and not report["missing_columns"]
    return report


def public_report(report):
    """Report without the cleaned records (safe to return over the API / store)."""
    return {k: v for k, v in report.items() if k != "records"}


class _Rules:
    @staticmethod
    def stops(r, rec, ctx, err):
        lat, e1 = _num(r.get("latitude"))
        lng, e2 = _num(r.get("longitude"))
        if e1:
            err("latitude", e1)
        if e2:
            err("longitude", e2)
        if (lat is None) != (lng is None) and not (e1 or e2):
            err("latitude", "Provide both latitude and longitude, or neither.")
        if lat is not None and not -90 <= lat <= 90:
            err("latitude", "Latitude must be between -90 and 90.")
        if lng is not None and not -180 <= lng <= 180:
            err("longitude", "Longitude must be between -180 and 180.")
        rec.update(name=r["name"], code=r.get("code") or None, latitude=lat, longitude=lng,
                   district=r.get("district") or None, is_demo=_bool(r.get("is_demo")))

    @staticmethod
    def routes(r, rec, ctx, err):
        for f in ("source", "destination"):
            if r[f].lower() not in ctx.stops:
                err(f, f"Unknown stop '{r[f]}'. Import stops first or correct the name.")
        if r["source"].lower() == r["destination"].lower():
            err("destination", "Source and destination must be different.")
        d, e = _num(r.get("distance_km"))
        if e:
            err("distance_km", e)
        elif d is not None and d < 0:
            err("distance_km", "Distance cannot be negative.")
        rec.update(code=r["code"], source=r["source"], destination=r["destination"], distance_km=d, is_demo=_bool(r.get("is_demo")))

    @staticmethod
    def route_stops(r, rec, ctx, err):
        if r["route_code"] not in ctx.routes:
            err("route_code", f"Unknown route '{r['route_code']}'. Import routes first.")
        if r["stop_name"].lower() not in ctx.stops:
            err("stop_name", f"Unknown stop '{r['stop_name']}'.")
        try:
            seq = int(float(r["sequence"]))
            if seq < 1 or float(r["sequence"]) != seq:
                raise ValueError
        except ValueError:
            err("sequence", "Sequence must be a whole number of 1 or more.")
            seq = None
        km, e1 = _num(r.get("distance_from_start_km"))
        off, e2 = _num(r.get("offset_minutes"))
        if e1:
            err("distance_from_start_km", e1)
        elif km is not None and km < 0:
            err("distance_from_start_km", "Distance cannot be negative.")
        if e2:
            err("offset_minutes", e2)
        elif off is not None and (off < 0 or off != int(off)):
            err("offset_minutes", "Offset must be a whole number of minutes, 0 or more.")
        rec.update(route_code=r["route_code"], stop_name=r["stop_name"], sequence=seq,
                   distance_from_start_km=km, offset_minutes=int(off) if off is not None else None)

    @staticmethod
    def services(r, rec, ctx, err):
        if r["route_code"] not in ctx.routes:
            err("route_code", f"Unknown route '{r['route_code']}'. Import routes first.")
        rec.update(service_no=r["service_no"], name=r.get("name") or r["service_no"], route_code=r["route_code"],
                   service_type=r["service_type"], is_demo=_bool(r.get("is_demo")))

    @staticmethod
    def schedules(r, rec, ctx, err):
        if r["service_no"] not in ctx.services:
            err("service_no", f"Unknown service '{r['service_no']}'. Import services first.")
        dep, arr = parse_hhmm(r["departure_time"]), parse_hhmm(r["arrival_time"])
        if dep is None:
            err("departure_time", f"'{r['departure_time']}' is not a valid HH:MM time.")
        if arr is None:
            err("arrival_time", f"'{r['arrival_time']}' is not a valid HH:MM time.")
        if dep is not None and arr is not None and dep == arr:
            err("arrival_time", "Arrival time equals departure time.")
        days = r.get("operating_days") or "Daily"
        if parse_days(days) is None:
            err("operating_days", "Use 'Daily' or a comma list of Mon,Tue,Wed,Thu,Fri,Sat,Sun.")
        rec.update(service_no=r["service_no"], departure_time=f"{dep // 60:02d}:{dep % 60:02d}" if dep is not None else r["departure_time"],
                   arrival_time=f"{arr // 60:02d}:{arr % 60:02d}" if arr is not None else r["arrival_time"], operating_days=days)

    @staticmethod
    def fares(r, rec, ctx, err):
        if r["service_no"] not in ctx.services:
            err("service_no", f"Unknown service '{r['service_no']}'. Import services first.")
        amt, e = _num(r["amount_inr"])
        if e:
            err("amount_inr", e)
        elif amt is None or amt <= 0:
            err("amount_inr", "Fare must be greater than zero.")
        rec.update(service_no=r["service_no"], amount_inr=amt, is_demo=_bool(r.get("is_demo")))


def _check_route_stop_groups(records, ctx, err):
    groups = {}
    for rec in records:
        groups.setdefault(rec["route_code"], []).append(rec)
    for code, items in groups.items():
        items.sort(key=lambda x: x["sequence"] or 0)
        first_row = items[0]["_row"]
        seqs = [x["sequence"] for x in items]
        if seqs != list(range(1, len(items) + 1)):
            err(first_row, "sequence", f"Route {code}: stop sequence must run 1..{len(items)} without gaps.")
            continue
        if len(items) < 2:
            err(first_row, "sequence", f"Route {code}: at least two stops are required.")
        info = ctx.routes.get(code)
        if info:
            if items[0]["stop_name"].lower() != info["source"]:
                err(items[0]["_row"], "stop_name", f"Route {code}: first stop must be the route source.")
            if items[-1]["stop_name"].lower() != info["destination"]:
                err(items[-1]["_row"], "stop_name", f"Route {code}: last stop must be the route destination.")
        for field_, label in (("distance_from_start_km", "distance"), ("offset_minutes", "offset")):
            prev = None
            for x in items:
                val = x[field_]
                if val is None:
                    continue
                if prev is not None and val < prev:
                    err(x["_row"], field_, f"Route {code}: {label} decreases along the route.")
                prev = val
