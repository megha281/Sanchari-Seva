"""Small, dependency-free time helpers. Times are stored as 'HH:MM' strings."""
import re

DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
PERIODS = {  # name: (start_minute, end_minute) ; night wraps midnight
    "morning": (300, 720),
    "afternoon": (720, 1020),
    "evening": (1020, 1260),
    "night": (1260, 300),
}
PERIOD_LABELS = {
    "morning": "Morning (05:00–11:59)",
    "afternoon": "Afternoon (12:00–16:59)",
    "evening": "Evening (17:00–20:59)",
    "night": "Night (21:00–04:59)",
}
_HHMM = re.compile(r"^([01]?\d|2[0-3]):([0-5]\d)$")


def parse_hhmm(value):
    """'07:05' -> 425. Returns None when invalid."""
    if value is None:
        return None
    m = _HHMM.match(str(value).strip())
    return int(m.group(1)) * 60 + int(m.group(2)) if m else None


def fmt_hhmm(minutes):
    minutes = int(round(minutes)) % 1440
    return f"{minutes // 60:02d}:{minutes % 60:02d}"


def period_of(minute):
    minute = int(minute) % 1440
    for name, (a, b) in PERIODS.items():
        if a < b and a <= minute < b:
            return name
        if a > b and (minute >= a or minute < b):
            return name
    return "night"


def duration_between(dep_min, arr_min):
    """Minutes from departure to arrival, assuming arrival may be on the next day. 0 means invalid."""
    return (arr_min - dep_min) % 1440


def parse_days(value):
    """'Daily' or 'Mon,Tue' -> set of weekday indices (Mon=0). None when invalid."""
    if value is None or str(value).strip() == "":
        return set(range(7))
    text = str(value).strip()
    if text.lower() == "daily":
        return set(range(7))
    out = set()
    for part in text.split(","):
        p = part.strip().title()[:3]
        if p not in DAYS:
            return None
        out.add(DAYS.index(p))
    return out or None


def fmt_duration(minutes):
    h, m = divmod(int(minutes), 60)
    return f"{h}h {m:02d}m" if h else f"{m}m"
