"""Generate the illustrative DEMO dataset CSVs in data/demo/.

All records are demonstration data. Coordinates are approximate city-level
positions; distances, timings and fares are illustrative and NOT verified KSRTC
operating information. Replace data/demo/*.csv with verified data to go live.
"""
import csv
from pathlib import Path

OUT = Path(__file__).resolve().parents[2] / "data" / "demo"

STOPS = {  # name: (lat, lng, district)
    "Bengaluru": (12.9716, 77.5946, "Bengaluru Urban"),
    "Kengeri": (12.9177, 77.4833, "Bengaluru Urban"),
    "Ramanagara": (12.7157, 77.2806, "Ramanagara"),
    "Channapatna": (12.6519, 77.2067, "Ramanagara"),
    "Maddur": (12.5846, 77.0435, "Mandya"),
    "Mandya": (12.5218, 76.8951, "Mandya"),
    "Srirangapatna": (12.4141, 76.6944, "Mandya"),
    "Mysuru": (12.2958, 76.6394, "Mysuru"),
    "Nelamangala": (13.0957, 77.3937, "Bengaluru Rural"),
    "Kunigal": (13.0230, 77.0252, "Tumakuru"),
    "Channarayapatna": (12.9040, 76.3890, "Hassan"),
    "Hassan": (13.0072, 76.1004, "Hassan"),
    "Sakleshpura": (12.9420, 75.7841, "Hassan"),
    "Mangaluru": (12.9141, 74.8560, "Dakshina Kannada"),
    "Tumakuru": (13.3379, 77.1173, "Tumakuru"),
    "Chitradurga": (14.2251, 76.3980, "Chitradurga"),
    "Davanagere": (14.4644, 75.9218, "Davanagere"),
    "Haveri": (14.7937, 75.4047, "Haveri"),
    "Hubballi": (15.3647, 75.1240, "Dharwad"),
    "Tiptur": (13.2590, 76.4790, "Tumakuru"),
    "Arsikere": (13.3140, 76.2590, "Hassan"),
    "Tarikere": (13.7100, 75.8140, "Chikkamagaluru"),
    "Bhadravathi": (13.8484, 75.7050, "Shivamogga"),
    "Shivamogga": (13.9299, 75.5681, "Shivamogga"),
    "Hunsur": (12.3037, 76.2900, "Mysuru"),
    "Kushalnagar": (12.4590, 75.9560, "Kodagu"),
    "Madikeri": (12.4244, 75.7382, "Kodagu"),
    "Sullia": (12.5570, 75.3900, "Dakshina Kannada"),
    "Puttur": (12.7590, 75.2010, "Dakshina Kannada"),
    "Bantwal": (12.9061, 75.0335, "Dakshina Kannada"),
    "Surathkal": (13.0100, 74.7940, "Dakshina Kannada"),
    "Mulki": (13.0900, 74.7890, "Dakshina Kannada"),
    "Padubidri": (13.1368, 74.7788, "Udupi"),
    "Kaup": (13.2260, 74.7480, "Udupi"),
    "Udupi": (13.3409, 74.7421, "Udupi"),
}

# code, source, dest, stops: (name, km_from_start, offset_minutes)
ROUTES = [
    ("BLR-MYS", [("Bengaluru", 0, 0), ("Kengeri", 14, 30), ("Ramanagara", 48, 65), ("Channapatna", 60, 80),
                 ("Maddur", 82, 100), ("Mandya", 98, 115), ("Srirangapatna", 125, 150), ("Mysuru", 145, 180)]),
    ("BLR-MNG", [("Bengaluru", 0, 0), ("Nelamangala", 25, 40), ("Kunigal", 70, 100), ("Channarayapatna", 140, 200),
                 ("Hassan", 180, 245), ("Sakleshpura", 220, 305), ("Mangaluru", 350, 480)]),
    ("BLR-HBL", [("Bengaluru", 0, 0), ("Tumakuru", 70, 90), ("Chitradurga", 200, 230), ("Davanagere", 260, 310),
                 ("Haveri", 330, 380), ("Hubballi", 410, 450)]),
    ("MYS-MNG", [("Mysuru", 0, 0), ("Hunsur", 45, 55), ("Kushalnagar", 90, 100), ("Madikeri", 120, 140),
                 ("Sullia", 175, 235), ("Puttur", 215, 285), ("Bantwal", 250, 335), ("Mangaluru", 275, 370)]),
    ("BLR-SMG", [("Bengaluru", 0, 0), ("Tumakuru", 70, 85), ("Tiptur", 140, 160), ("Arsikere", 185, 205),
                 ("Tarikere", 240, 265), ("Bhadravathi", 262, 295), ("Shivamogga", 280, 320)]),
    ("MNG-UDP", [("Mangaluru", 0, 0), ("Surathkal", 14, 25), ("Mulki", 27, 40), ("Padubidri", 38, 55),
                 ("Kaup", 50, 70), ("Udupi", 58, 85)]),
]

# service specs: (suffix, name-type, service_type, [departures], duration_factor, days)
D = "Daily"
SERVICES = {
    "BLR-MYS": [("01", "Ordinary", ["06:00", "09:30", "13:00", "17:30"], 1.08, D),
                ("02", "Express", ["07:00", "12:00", "18:30"], 0.95, D),
                ("03", "Rajahamsa", ["08:15", "15:45"], 0.92, D),
                ("04", "Airavat", ["06:30", "10:00", "14:30", "21:30"], 0.88, D)],
    "BLR-MNG": [("01", "Express", ["06:15", "09:00", "14:00"], 1.0, D),
                ("02", "Rajahamsa", ["08:30", "20:45"], 0.96, D),
                ("03", "Airavat", ["21:00", "22:00"], 0.98, D),
                ("04", "Non-AC Sleeper", ["22:30"], 1.08, "Fri,Sat,Sun")],
    "BLR-HBL": [("01", "Express", ["06:00", "10:30", "16:00"], 1.0, D),
                ("02", "Airavat", ["21:30"], 0.94, D),
                ("03", "Ordinary", ["05:30", "13:30"], 1.12, D)],
    "MYS-MNG": [("01", "Express", ["06:45", "11:15"], 1.0, D),
                ("02", "Rajahamsa", ["14:30"], 0.95, D)],
    "BLR-SMG": [("01", "Express", ["06:30", "11:00", "15:30"], 1.0, D),
                ("02", "Rajahamsa", ["09:15", "22:15"], 0.95, D)],
    "MNG-UDP": [("01", "Ordinary", ["06:00", "07:30", "09:00", "11:30", "14:00", "16:30", "18:30"], 1.0, D),
                ("02", "Express", ["08:00", "12:30", "17:00"], 0.9, D)],
}
FARE_RATE = {"Ordinary": 1.25, "Express": 1.6, "Rajahamsa": 2.1, "Airavat": 2.6, "Non-AC Sleeper": 2.4}
FARE_ROUTES = {"BLR-MYS", "BLR-MNG", "MNG-UDP"}


def hhmm(m):
    m %= 1440
    return f"{m // 60:02d}:{m % 60:02d}"


def tomin(s):
    h, m = s.split(":")
    return int(h) * 60 + int(m)


def reverse_stops(stops):
    tk, to = stops[-1][1], stops[-1][2]
    return [(n, tk - k, to - o) for n, k, o in reversed(stops)]


def write(name, header, rows):
    OUT.mkdir(parents=True, exist_ok=True)
    with open(OUT / name, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(header)
        w.writerows(rows)


def main():
    used = {n for _, st in ROUTES for n, _, _ in st}
    write("stops.csv", ["name", "code", "latitude", "longitude", "district", "is_demo"],
          [[n, n[:3].upper(), STOPS[n][0], STOPS[n][1], STOPS[n][2], "true"] for n in STOPS if n in used])
    routes, rstops, services, schedules, fares = [], [], [], [], []
    for code, stops in ROUTES:
        for direction in ("fwd", "rev"):
            st = stops if direction == "fwd" else reverse_stops(stops)
            src, dst = st[0][0], st[-1][0]
            rcode = f"R-{src[:3].upper()}-{dst[:3].upper()}"
            routes.append([rcode, src, dst, st[-1][1], "true"])
            for i, (n, km, off) in enumerate(st, 1):
                rstops.append([rcode, n, i, km, off])
            total = st[-1][2]
            for suf, typ, deps, factor, days in SERVICES[code]:
                sno = f"DEMO-{src[:3].upper()}-{dst[:3].upper()}-{suf}"
                services.append([sno, f"{src} to {dst} {typ} (demo)", rcode, typ, "true"])
                for d in deps:
                    dep = tomin(d) + (30 if direction == "rev" else 0)
                    schedules.append([sno, hhmm(dep), hhmm(dep + round(total * factor)), days])
                if code in FARE_ROUTES:
                    fares.append([sno, round(st[-1][1] * FARE_RATE[typ] / 5) * 5, "true"])
    write("routes.csv", ["code", "source", "destination", "distance_km", "is_demo"], routes)
    write("route_stops.csv", ["route_code", "stop_name", "sequence", "distance_from_start_km", "offset_minutes"], rstops)
    write("services.csv", ["service_no", "name", "route_code", "service_type", "is_demo"], services)
    write("schedules.csv", ["service_no", "departure_time", "arrival_time", "operating_days"], schedules)
    write("fares.csv", ["service_no", "amount_inr", "is_demo"], fares)
    print(f"stops={len(used)} routes={len(routes)} services={len(services)} schedules={len(schedules)} fares={len(fares)}")


if __name__ == "__main__":
    main()
