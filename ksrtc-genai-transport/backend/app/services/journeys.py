"""Pure-Python journey search and planning over an in-memory catalog.

The catalog is built from database rows (see services/catalog.py) so that all
results are derived from stored records. No ORM imports here, which keeps the
logic unit-testable.
"""
from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Optional

from .timeutil import fmt_hhmm, period_of

ALIASES = {
    "bangalore": "bengaluru", "bengalooru": "bengaluru", "blr": "bengaluru", "bengalore": "bengaluru",
    "mysore": "mysuru", "mangalore": "mangaluru", "mangalooru": "mangaluru", "hubli": "hubballi",
    "shimoga": "shivamogga", "tumkur": "tumakuru", "belgaum": "belagavi",
    "mercara": "madikeri", "chikmagalur": "chikkamagaluru", "davangere": "davanagere", "udipi": "udupi",
}
MIN_LAYOVER = 15
MAX_LAYOVER = 240


def norm(text):
    return re.sub(r"[^a-z0-9 ]+", " ", (text or "").lower()).strip()


@dataclass
class RStop:
    stop_id: int
    name: str
    seq: int
    km: Optional[float]
    offset: Optional[int]


@dataclass
class Sched:
    id: int
    dep: int
    arr: int
    days: set
    days_label: str


@dataclass
class Svc:
    id: int
    service_no: str
    name: str
    service_type: str
    route_id: int
    route_code: str
    is_demo: bool
    stops: list
    schedules: list
    fare: Optional[float] = None


@dataclass
class Leg:
    svc: Svc
    sched: Sched
    from_id: int
    to_id: int
    from_name: str
    to_name: str
    dep_abs: int
    arr_abs: int
    intermediate: list
    full_route: bool
    distance_km: Optional[float]

    @property
    def duration(self):
        return self.arr_abs - self.dep_abs

    @property
    def fare(self):
        return self.svc.fare if (self.full_route and self.svc.fare is not None) else None

    def to_dict(self):
        if self.fare is not None:
            note = None
        elif self.svc.fare is not None:
            note = "Fare is listed for the full route only."
        else:
            note = "No fare recorded in the dataset."
        return {
            "schedule_id": self.sched.id,
            "service_id": self.svc.id,
            "service_no": self.svc.service_no,
            "service_name": self.svc.name,
            "service_type": self.svc.service_type,
            "route_id": self.svc.route_id,
            "route_code": self.svc.route_code,
            "source": self.from_name,
            "destination": self.to_name,
            "departure": fmt_hhmm(self.dep_abs),
            "arrival": fmt_hhmm(self.arr_abs),
            "arrives_next_day": self.arr_abs // 1440 > self.dep_abs // 1440,
            "duration_min": self.duration,
            "distance_km": self.distance_km,
            "intermediate_stops": self.intermediate,
            "operating_days": self.sched.days_label,
            "fare_inr": self.fare,
            "fare_note": note,
            "is_demo": self.svc.is_demo,
        }


class Catalog:
    def __init__(self, stops: dict, services: list):
        self.stops = stops  # id -> {"name","lat","lng"}
        self.services = services
        self.by_name = {norm(s["name"]): sid for sid, s in stops.items()}

    # ---- stop resolution -------------------------------------------------
    def resolve_stop(self, text):
        """Return a stop id for free text (exact, alias, unique prefix/substring) or None."""
        t = norm(text or "")
        if not t:
            return None
        t = ALIASES.get(t, t)
        if t in self.by_name:
            return self.by_name[t]
        hits = {sid for n, sid in self.by_name.items() if n.startswith(t)}
        if len(hits) == 1:
            return hits.pop()
        hits = {sid for n, sid in self.by_name.items() if t in n}
        return hits.pop() if len(hits) == 1 else None

    def find_stops_in_text(self, text):
        """Stops mentioned in a sentence, as sorted (position, stop_id)."""
        t = " " + norm(text) + " "
        names = dict(self.by_name)
        for alias, target in ALIASES.items():
            if target in self.by_name:
                names.setdefault(alias, self.by_name[target])
        found = {}
        for n, sid in names.items():
            m = re.search(r"(?<![a-z0-9])" + re.escape(n) + r"(?![a-z0-9])", t)
            if m and (sid not in found or m.start() < found[sid]):
                found[sid] = m.start()
        return sorted((pos, sid) for sid, pos in found.items())

    # ---- legs -------------------------------------------------------------
    def legs(self, src, dst, weekday=None, service_type=None):
        out = []
        for svc in self.services:
            if service_type and svc.service_type.lower() != service_type.lower():
                continue
            ids = [s.stop_id for s in svc.stops]
            if src not in ids or dst not in ids:
                continue
            i, j = ids.index(src), ids.index(dst)
            if i >= j:
                continue
            a, b = svc.stops[i], svc.stops[j]
            full = i == 0 and j == len(svc.stops) - 1
            total_off = svc.stops[-1].offset
            km = (b.km - a.km) if (a.km is not None and b.km is not None) else None
            for sc in svc.schedules:
                if weekday is not None and weekday not in sc.days:
                    continue
                dur = (sc.arr - sc.dep) % 1440
                if dur == 0:
                    continue
                if full:
                    dep_abs, arr_abs = sc.dep, sc.dep + dur
                elif a.offset is not None and b.offset is not None and total_off:
                    scale = dur / total_off
                    dep_abs = sc.dep + round(a.offset * scale)
                    arr_abs = sc.dep + round(b.offset * scale)
                    if arr_abs <= dep_abs:
                        continue
                else:
                    continue  # segment timing cannot be established from the data
                out.append(Leg(svc, sc, src, dst, a.name, b.name, dep_abs, arr_abs,
                               [s.name for s in svc.stops[i + 1:j]], full, km))
        return out

    # ---- direct search ----------------------------------------------------
    def search(self, src, dst, weekday=None, period=None, after_min=None, service_type=None,
               max_duration=None, sort="departure"):
        legs = self.legs(src, dst, weekday, service_type)
        if period:
            legs = [l for l in legs if period_of(l.dep_abs) == period]
        if after_min is not None:
            legs = [l for l in legs if l.dep_abs % 1440 >= after_min]
        if max_duration:
            legs = [l for l in legs if l.duration <= max_duration]
        keys = {
            "departure": lambda l: (l.dep_abs, l.duration),
            "duration": lambda l: (l.duration, l.dep_abs),
            "fare": lambda l: (l.fare is None, l.fare or 0, l.dep_abs),
        }
        return sorted(legs, key=keys.get(sort, keys["departure"]))

    # ---- planning ---------------------------------------------------------
    def plan(self, src, dst, weekday=None, period=None, after_min=None, preference="fastest",
             direct_only=False, max_duration=None, service_type=None, limit=10):
        journeys = [_journey([l]) for l in self.search(src, dst, weekday, period, after_min, service_type, max_duration)]
        if not direct_only:
            journeys += self._transfers(src, dst, weekday, period, after_min, service_type, max_duration)
        keys = {
            "fastest": lambda j: (j["duration_min"], j["transfers"], j["_dep"]),
            "fewest_transfers": lambda j: (j["transfers"], j["duration_min"], j["_dep"]),
            "earliest": lambda j: (j["_dep"], j["duration_min"]),
            "cheapest": lambda j: (j["total_fare_inr"] is None, j["total_fare_inr"] or 0, j["duration_min"]),
        }
        journeys.sort(key=keys.get(preference, keys["fastest"]))
        journeys = journeys[:limit]
        for n, j in enumerate(journeys, 1):
            j["rank"] = n
            j.pop("_dep", None)
        return journeys, ranking_explanation(preference, direct_only, period, after_min, max_duration)

    def _transfers(self, src, dst, weekday, period, after_min, service_type, max_duration):
        after_src, before_dst = set(), set()
        for svc in self.services:
            ids = [s.stop_id for s in svc.stops]
            if src in ids:
                after_src.update(ids[ids.index(src) + 1:])
            if dst in ids:
                before_dst.update(ids[:ids.index(dst)])
        out = []
        for x in (after_src & before_dst) - {src, dst}:
            first = self.legs(src, x, weekday, service_type)
            if period:
                first = [l for l in first if period_of(l.dep_abs) == period]
            if after_min is not None:
                first = [l for l in first if l.dep_abs % 1440 >= after_min]
            second = sorted(self.legs(x, dst, weekday, service_type), key=lambda l: l.dep_abs)
            for a in first:
                for b in second:
                    if a.svc.id == b.svc.id:
                        continue
                    wait = b.dep_abs - a.arr_abs
                    if MIN_LAYOVER <= wait <= MAX_LAYOVER:
                        j = _journey([a, b])
                        if not max_duration or j["duration_min"] <= max_duration:
                            out.append(j)
                        break  # earliest workable connection for this first leg
        return out


def _journey(legs):
    first, last = legs[0], legs[-1]
    fares = [l.fare for l in legs]
    complete = all(f is not None for f in fares)
    points = [{"stop": legs[k].to_name, "wait_min": legs[k + 1].dep_abs - legs[k].arr_abs} for k in range(len(legs) - 1)]
    return {
        "id": "+".join(f"{l.svc.service_no}@{fmt_hhmm(l.dep_abs)}" for l in legs),
        "kind": "direct" if len(legs) == 1 else "transfer",
        "transfers": len(legs) - 1,
        "departure": fmt_hhmm(first.dep_abs),
        "arrival": fmt_hhmm(last.arr_abs),
        "arrives_next_day": last.arr_abs // 1440 > first.dep_abs // 1440,
        "duration_min": last.arr_abs - first.dep_abs,
        "legs": [l.to_dict() for l in legs],
        "transfer_points": points,
        "total_fare_inr": sum(fares) if complete else None,
        "fare_complete": complete,
        "notes": ([] if len(legs) == 1 else
                  ["Connection is derived from listed timetable data only. Delays and missed connections are not modelled; "
                   "a transfer is not guaranteed."]),
        "is_demo": any(l.svc.is_demo for l in legs),
        "_dep": first.dep_abs,
    }


def ranking_explanation(preference, direct_only, period, after_min, max_duration):
    base = {
        "fastest": "Options are ordered by total recorded journey time, shortest first; ties favour fewer transfers.",
        "fewest_transfers": "Options are ordered by number of transfers first, then by total recorded journey time.",
        "earliest": "Options are ordered by departure time, earliest first.",
        "cheapest": "Options are ordered by total fare where fares exist; journeys without a complete fare record are listed last.",
    }.get(preference, "Options are ordered by total recorded journey time.")
    extra = []
    if direct_only:
        extra.append("Only direct services are shown.")
    else:
        extra.append("Single-transfer options appear only when a different service departs the transfer stop "
                     f"{MIN_LAYOVER}–{MAX_LAYOVER} minutes after arrival on the same day.")
    if period:
        extra.append(f"Filtered to departures in the {period}.")
    if after_min is not None:
        extra.append(f"Filtered to departures at or after {fmt_hhmm(after_min)}.")
    if max_duration:
        extra.append(f"Journeys longer than {max_duration} minutes are excluded.")
    return " ".join([base] + extra)
