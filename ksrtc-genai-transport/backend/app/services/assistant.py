"""Grounded travel-assistant workflow.

Passenger query -> rule-based extraction (Gemini-assisted only when needed) -> catalog query ->
validated, compact FACTS -> Gemini phrasing (or database-mode wording) -> output check -> reply.

Gemini never receives database access, only the small FACTS object built here.
"""
from __future__ import annotations

import json
import re
import time
from datetime import date, timedelta

from .gemini_service import GeminiService, GeminiUnavailable
from .journeys import Catalog, norm
from .timeutil import PERIODS, fmt_duration, fmt_hhmm

WEEKDAYS = {"monday": 0, "tuesday": 1, "wednesday": 2, "thursday": 3, "friday": 4, "saturday": 5, "sunday": 6}
MAX_MESSAGE = 500
DEMO_NOTICE = "These are illustrative demo records, not verified current KSRTC operating information."


# ---------------------------------------------------------------- extraction
def parse_when(text, today: date):
    t = text.lower()
    m = re.search(r"\b(20\d\d)-(\d\d)-(\d\d)\b", t)
    if m:
        try:
            return date(int(m.group(1)), int(m.group(2)), int(m.group(3)))
        except ValueError:
            return None
    if "day after tomorrow" in t:
        return today + timedelta(days=2)
    if "tomorrow" in t:
        return today + timedelta(days=1)
    if re.search(r"\b(today|tonight)\b", t):
        return today
    for name, wd in WEEKDAYS.items():
        if re.search(r"\b" + name + r"\b", t):
            return today + timedelta(days=(wd - today.weekday()) % 7)
    return None


def parse_after(text):
    m = re.search(r"\b(?:after|at|around|post)\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b", text.lower())
    if not m:
        return None
    h, mi, ap = int(m.group(1)), int(m.group(2) or 0), m.group(3)
    if ap == "pm" and h < 12:
        h += 12
    if ap == "am" and h == 12:
        h = 0
    if h > 23 or mi > 59 or (not ap and not m.group(2) and h < 5):
        return None
    return h * 60 + mi


def parse_period(text):
    t = text.lower()
    if "tonight" in t or "overnight" in t or re.search(r"\bnight\b", t):
        return "night"
    for p in PERIODS:
        if re.search(r"\b" + p + r"\b", t):
            return p
    return None


def label_stops(text, cat: Catalog):
    """Return (source_id, dest_id, mentioned ids in order) using 'from'/'to' cues."""
    t = " " + norm(text) + " "
    found = cat.find_stops_in_text(text)
    src = dst = None
    for pos, sid in found:
        before = t[max(0, pos - 12):pos + 1]
        if " from " in before and src is None:
            src = sid
        elif re.search(r"\b(to|towards|for|reach)\s*$", t[max(0, pos - 12):pos + 1].rstrip()) and dst is None:
            dst = sid
    ids = [sid for _, sid in found]
    unl = [s for s in ids if s not in (src, dst)]
    if src is None and dst is None and len(unl) >= 2:
        src, dst = unl[0], unl[1]
    elif src is not None and dst is None and unl:
        dst = unl[0]
    elif dst is not None and src is None and unl:
        src = unl[0]
    return src, dst, ids


def detect_intent(text):
    t = text.lower()
    if re.match(r"^\s*(hi|hello|hey|namaste|help|what can you do|how does this work)\b", t):
        return "help"
    if re.search(r"\b(stops?|stopping|halts?|via|pass through|along)\b", t) and re.search(r"\b(which|what|list|include|included|on|along|between|show)\b", t):
        return "stops"
    if re.search(r"\b(alternative|alternate|another|other route|other option|different route|something else)\b", t):
        return "alternative"
    if re.search(r"\b(compare|comparison|versus|vs)\b", t):
        return "compare"
    if re.search(r"\b(shortest|fastest|quickest|least time|minimum duration|least duration)\b", t):
        return "shortest"
    if re.search(r"\b(cheapest|lowest fare|fare|fares|price|cost|ticket)\b", t):
        return "cheapest"
    if re.search(r"\b(information|info|details|about this|tell me about)\b", t):
        return "info"
    if re.search(r"\b(travel|go|going|reach|services?|buses|bus|departing|departures?|leaving|timings?|schedule|route|routes)\b", t):
        return "search"
    return None


def extract_rules(text, cat: Catalog, ctx: dict, today: date):
    src, dst, mentioned = label_stops(text, cat)
    intent = detect_intent(text)
    d = parse_when(text, today)
    types = {s.service_type.lower(): s.service_type for s in cat.services}
    stype = next((v for k, v in types.items() if re.search(r"\b" + re.escape(k) + r"\b", text.lower())), None)
    return {
        "intent": intent, "source_id": src, "dest_id": dst, "mentioned": mentioned,
        "date": d, "period": parse_period(text), "after_min": parse_after(text), "service_type": stype,
        "direct_only": bool(re.search(r"\b(direct|non[- ]?stop|without (a )?(change|transfer))\b", text.lower())),
    }


def merge_gemini(ex: dict, g: dict, cat: Catalog, today: date):
    """Fill gaps left by the rules with Gemini's structured extraction, validating every value."""
    if not isinstance(g, dict):
        return ex
    if ex["intent"] is None and g.get("intent") in {"search", "stops", "compare", "shortest", "alternative", "cheapest", "info", "help"}:
        ex["intent"] = g["intent"]
    if ex["source_id"] is None and g.get("source"):
        ex["source_id"] = cat.resolve_stop(str(g["source"]))
    if ex["dest_id"] is None and g.get("destination"):
        ex["dest_id"] = cat.resolve_stop(str(g["destination"]))
    if ex["period"] is None and g.get("period") in PERIODS:
        ex["period"] = g["period"]
    if ex["date"] is None and isinstance(g.get("date"), str):
        ex["date"] = parse_when(g["date"], today)
    if ex["after_min"] is None and isinstance(g.get("after_time"), str):
        m = re.match(r"^(\d{1,2}):(\d{2})$", g["after_time"])
        if m and int(m.group(1)) < 24 and int(m.group(2)) < 60:
            ex["after_min"] = int(m.group(1)) * 60 + int(m.group(2))
    return ex


# ------------------------------------------------------------------- facts
def compact(journeys, limit=8):
    out = []
    for j in journeys[:limit]:
        out.append({
            "kind": j["kind"], "transfers": j["transfers"], "departure": j["departure"],
            "arrival": j["arrival"] + (" (+1 day)" if j["arrives_next_day"] else ""),
            "duration": fmt_duration(j["duration_min"]), "duration_min": j["duration_min"],
            "total_fare_inr": j["total_fare_inr"],
            "legs": [{"service_no": l["service_no"], "service_type": l["service_type"], "from": l["source"], "to": l["destination"],
                      "departs": l["departure"], "arrives": l["arrival"], "operating_days": l["operating_days"],
                      "fare_inr": l["fare_inr"], "intermediate_stops": l["intermediate_stops"]} for l in j["legs"]],
            "transfer_points": j["transfer_points"],
        })
    return out


_SVC_RE = re.compile(r"\b[A-Z]{3,}(?:-[A-Z0-9]+){2,}\b")
_TIME_RE = re.compile(r"\b\d{2}:\d{2}\b")


def reply_is_grounded(reply, facts):
    """True only if every time, service number and rupee amount in `reply` appears in FACTS."""
    blob = json.dumps(facts, ensure_ascii=False)
    times, svcs = set(_TIME_RE.findall(blob)), set(_SVC_RE.findall(blob))
    nums = {float(x) for x in re.findall(r"(?<![\d.])(\d+(?:\.\d+)?)", blob)}
    if any(t not in times for t in _TIME_RE.findall(reply)):
        return False
    if any(x not in svcs for x in _SVC_RE.findall(reply)):
        return False
    for amt in re.findall(r"(?:₹|Rs\.?\s?|INR\s?)(\d[\d,]*(?:\.\d+)?)", reply):
        if float(amt.replace(",", "")) not in nums:
            return False
    return True


def database_reply(kind, facts):
    """Deterministic wording built only from retrieved records."""
    q, res, notes = facts.get("query", {}), facts.get("results", []), facts.get("notes", [])
    where = f"{q.get('source')} to {q.get('destination')}" if q.get("source") else "this journey"
    when = " ".join(x for x in [f"on {q['date']}" if q.get("date") else "", f"in the {q['period']}" if q.get("period") else "",
                                f"at or after {q['after']}" if q.get("after") else ""] if x)
    if kind == "stops":
        r = facts.get("route")
        if not r:
            return " ".join(["No route between these places is listed in the dataset."] + notes)
        return f"Route {r['code']} ({r['source']} to {r['destination']}) lists {len(r['stops'])} stops: " + ", ".join(s["name"] for s in r["stops"]) + "."
    if kind == "info":
        c = facts.get("dataset", {})
        return (f"The dataset currently holds {c.get('routes', 0)} routes, {c.get('services', 0)} services, {c.get('stops', 0)} stops and "
                f"{c.get('schedules', 0)} timetable rows. It does not include live tracking, seat availability, delays or booking.")
    if not res:
        return " ".join([f"The current dataset has no matching services from {where} {when}.".replace(" .", ".")] + notes)
    first = res[0]
    short = min(res, key=lambda x: x["duration_min"])
    l0, s0 = first["legs"][0], short["legs"][0]
    if kind == "shortest":
        txt = (f"The shortest recorded journey from {where} takes {short['duration']}: {s0['service_no']} ({s0['service_type']}) "
               f"departs {short['departure']} and arrives {short['arrival']}.")
        if short["transfers"]:
            txt = f"The shortest recorded journey from {where} takes {short['duration']} with {short['transfers']} transfer, departing {short['departure']}."
    elif kind == "cheapest":
        priced = [r for r in res if r["total_fare_inr"] is not None]
        if priced:
            c = min(priced, key=lambda x: x["total_fare_inr"])
            txt = f"The lowest recorded fare from {where} is ₹{c['total_fare_inr']:.0f}, on {c['legs'][0]['service_no']} departing {c['departure']}."
        else:
            txt = "The current dataset does not record fares for these services."
    else:
        txt = (f"I found {len(res)} option(s) from {where} {when}. ".replace("  ", " ") +
               f"The earliest departs {first['departure']} ({l0['service_no']}, {l0['service_type']}) and arrives {first['arrival']} after "
               f"{first['duration']}. The shortest recorded duration is {short['duration']}, departing {short['departure']}.")
        if kind == "compare":
            txt += " Each option is compared in the cards below."
    return " ".join([txt] + notes)


REASON_NOTICE = {
    "no_api_key": "Gemini is not configured on this server, so this answer was produced directly from database records.",
    "gemini_error": "Gemini could not be reached, so this answer was produced directly from database records.",
    "empty_response": "Gemini returned no answer, so this answer was produced directly from database records.",
    "bad_json": "Gemini's understanding step failed, so this answer was produced directly from database records.",
    "sdk_missing": "The Google GenAI SDK is not installed, so this answer was produced directly from database records.",
    "validation_failed": "Gemini's wording was discarded because it mentioned details not in the retrieved records. "
                         "This answer comes directly from database records.",
}
JOURNEY_INTENTS = ("search", "compare", "shortest", "alternative", "cheapest", "info", "stops")


# ------------------------------------------------------------- orchestrator
class Assistant:
    def __init__(self, gemini: GeminiService, max_sessions=500):
        self.gemini = gemini
        self.sessions = {}
        self.max_sessions = max_sessions

    def _session(self, sid):
        if sid not in self.sessions:
            if len(self.sessions) >= self.max_sessions:
                self.sessions.pop(min(self.sessions, key=lambda k: self.sessions[k]["ts"]), None)
            self.sessions[sid] = {"ctx": {}, "history": [], "ts": 0}
        self.sessions[sid]["ts"] = time.time()
        return self.sessions[sid]

    def starter(self, cat: Catalog):
        base = [("Bengaluru", "Mangaluru", "How can I travel from {a} to {b}?"),
                ("Bengaluru", "Mysuru", "Which services are listed from {a} to {b}?"),
                ("Bengaluru", "Hubballi", "Find services from {a} to {b} in the morning"),
                ("Mysuru", "Mangaluru", "What stops are included from {a} to {b}?")]
        have = {s["name"] for s in cat.stops.values()}
        out = [t.format(a=a, b=b) for a, b, t in base if a in have and b in have]
        if not out and len(have) >= 2:
            a, b = sorted(have)[:2]
            out = [f"How can I travel from {a} to {b}?"]
        return out

    def chat(self, message, session_id, cat: Catalog, dataset: dict, today=None):
        today = today or date.today()
        message = (message or "").strip()[:MAX_MESSAGE]
        sess = self._session(session_id)
        ctx, hist = sess["ctx"], sess["history"]
        gem = self.gemini
        reason = None

        ex = extract_rules(message, cat, ctx, today)
        if gem.configured and ex["intent"] in (None, "search") and not ex["mentioned"] and len(message) > 3:
            try:
                names = sorted(s["name"] for s in cat.stops.values())
                ex = merge_gemini(ex, gem.extract(message, {"known_places": names[:80], "today": today.isoformat()}), cat, today)
            except GeminiUnavailable as e:
                reason = str(e)
        intent = ex["intent"] or ("search" if (ex["source_id"] or ex["dest_id"]) else None)

        src, dst = ex["source_id"], ex["dest_id"]
        if src is None and dst is None and len(ex["mentioned"]) == 1:
            dst = ex["mentioned"][0]            # "what about Mangaluru?" keeps the earlier origin
        src = src if src is not None else ctx.get("source_id")
        dst = dst if dst is not None else ctx.get("dest_id")
        period = ex["period"] or (ctx.get("period") if intent in JOURNEY_INTENTS and not ex["mentioned"] else None)
        when = ex["date"] or (date.fromisoformat(ctx["date"]) if ctx.get("date") and not ex["mentioned"] else None)

        facts = {"is_demo": dataset.get("is_demo", False), "dataset": dataset.get("counts", {})}
        cards, route, clarify, suggestions, grounded = [], None, False, [], False

        if intent == "help":
            reply = ("I can look up services between two places in the current dataset, list the stops on a route, compare options, "
                     "find the shortest recorded journey and suggest alternatives. I cannot book tickets, show live bus locations or "
                     "report delays or seat availability.")
            suggestions = self.starter(cat)
        elif intent is None:
            reply = ("I can help with bus information in the dataset: services between two places, stops on a route and journey "
                     "comparisons. Which journey are you planning?")
            clarify, suggestions = True, self.starter(cat)
        elif intent == "info" and src is None and dst is None:
            grounded, reply = True, database_reply("info", facts)
            suggestions = self.starter(cat)
        elif src is None or dst is None:
            known = f" I have {cat.stops[dst]['name']} as your destination." if dst else (f" I have {cat.stops[src]['name']} as your starting point." if src else "")
            reply = ("Where are you travelling from?" if src is None else "Where would you like to go?") + known
            clarify, suggestions = True, self.starter(cat)
        elif src == dst:
            reply, clarify, suggestions = "The starting point and destination are the same. Please choose two different places.", True, self.starter(cat)
        else:
            grounded = True
            sname, dname = cat.stops[src]["name"], cat.stops[dst]["name"]
            wd = when.weekday() if when else None
            facts["query"] = {"source": sname, "destination": dname, "date": when.isoformat() if when else None, "period": period,
                              "after": fmt_hhmm(ex["after_min"]) if ex["after_min"] is not None else None}
            kind = intent
            notes = []
            args = dict(weekday=wd, period=period, after_min=ex["after_min"], service_type=ex["service_type"])
            pref = "cheapest" if kind == "cheapest" else ("earliest" if kind == "search" else "fastest")
            journeys, _ = cat.plan(src, dst, preference=pref, direct_only=True, limit=40, **args)
            if kind == "alternative":
                shown = set(ctx.get("shown_ids", []))
                everything, _ = cat.plan(src, dst, preference="fastest", direct_only=False, limit=40, **args)
                journeys = [j for j in everything if j["id"] not in shown]
                if not journeys:
                    notes.append("No further options between these places can be established from the dataset.")
            elif not journeys and kind != "stops":
                journeys, _ = cat.plan(src, dst, preference="fastest", direct_only=False, limit=40, **args)
                if journeys:
                    notes.append("No direct service is listed; these options use one transfer based on listed times and are not guaranteed.")
            if kind == "shortest":
                journeys = sorted(journeys, key=lambda j: j["duration_min"])[:3]
            elif kind == "compare":
                journeys = sorted(journeys, key=lambda j: j["duration_min"])[:6]
            elif kind == "stops":
                svc = next((s for s in cat.services if [x.stop_id for x in s.stops].count(src) and [x.stop_id for x in s.stops].count(dst)
                            and [x.stop_id for x in s.stops].index(src) < [x.stop_id for x in s.stops].index(dst)), None)
                journeys = []
                if svc:
                    route = {"code": svc.route_code, "source": svc.stops[0].name, "destination": svc.stops[-1].name,
                             "stops": [{"name": x.name, "km": x.km, "offset_min": x.offset} for x in svc.stops]}
                    facts["route"] = route
            else:
                journeys = journeys[:10]
            if kind == "cheapest" and journeys and all(j["total_fare_inr"] is None for j in journeys):
                notes.append("The dataset has no fare records for these services.")
            if not journeys and not route:
                ids_from = {x.name for s in cat.services for k, y in enumerate(s.stops) if y.stop_id == src for x in s.stops[k + 1:]}
                notes.append(("From " + sname + " the dataset lists services to: " + ", ".join(sorted(ids_from)[:12]) + ".") if ids_from
                             else f"No services leaving {sname} are listed.")
            if any(j.get("is_demo") for j in journeys) or (route and facts["is_demo"]):
                notes.append(DEMO_NOTICE)
            facts["results"], facts["notes"] = compact(journeys), notes
            cards = journeys
            ctx.update(source_id=src, dest_id=dst, period=period, date=when.isoformat() if when else None)
            ids = [j["id"] for j in journeys]
            ctx["shown_ids"] = sorted(set(ctx.get("shown_ids", [])) | set(ids)) if kind == "alternative" else ids
            suggestions = (["Compare the available options", "Which option has the shortest recorded duration?",
                            "What stops are included on this route?", "Show me an alternative route"] if journeys or route else self.starter(cat))
            reply = database_reply(kind, facts)
            intent = kind

        mode, fallback_reason = "database", None
        if grounded:
            if not gem.configured:
                fallback_reason = "no_api_key"
            elif reason:
                fallback_reason = reason
            else:
                try:
                    text = gem.answer(message, facts, hist)
                    if reply_is_grounded(text, facts):
                        reply, mode = text, "gemini"
                    else:
                        fallback_reason = "validation_failed"
                except GeminiUnavailable as e:
                    fallback_reason = str(e)
        hist.append({"role": "passenger", "text": message})
        hist.append({"role": "assistant", "text": reply})
        del hist[:-12]
        return {"reply": reply, "mode": mode, "fallback_reason": fallback_reason, "notice": REASON_NOTICE.get(fallback_reason),
                "intent": intent, "clarification": clarify, "cards": cards, "route": route, "suggestions": suggestions[:5],
                "context": {"source": cat.stops[src]["name"] if src else None, "destination": cat.stops[dst]["name"] if dst else None,
                            "period": period, "date": when.isoformat() if when else None}}
