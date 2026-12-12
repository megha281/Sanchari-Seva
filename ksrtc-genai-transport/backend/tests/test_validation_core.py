from app.services.validation import LookupContext, SPECS, parse_csv, validate_frame
from tests.helpers import DEMO


def ctx():
    c = LookupContext()
    for n in ["Bengaluru", "Mysuru", "Mandya"]:
        c.stops[n.lower()] = n
    c.routes["R1"] = {"source": "bengaluru", "destination": "mysuru"}
    c.services["S1"] = "R1"
    return c


def run(entity, text, c=None):
    return validate_frame(entity, parse_csv(text.encode()), c or ctx())


def test_demo_files_are_valid_in_order():
    c = LookupContext()
    for entity in ["stops", "routes", "route_stops", "services", "schedules", "fares"]:
        rep = validate_frame(entity, parse_csv((DEMO / f"{entity}.csv").read_bytes()), c)
        assert rep["can_commit"], (entity, rep["errors"][:3])
        if entity == "stops":
            for r in rep["records"]:
                c.stops[r["name"].lower()] = r["name"]
        if entity == "routes":
            for r in rep["records"]:
                c.routes[r["code"]] = {"source": r["source"].lower(), "destination": r["destination"].lower()}
        if entity == "services":
            for r in rep["records"]:
                c.services[r["service_no"]] = r["route_code"]


def test_missing_required_column():
    rep = run("routes", "code,source\nR9,Bengaluru\n")
    assert not rep["can_commit"] and rep["missing_columns"] == ["destination"]


def test_invalid_reference_negative_distance_and_duplicates():
    rep = run("routes", "code,source,destination,distance_km\nR2,Bengaluru,Atlantis,10\nR3,Bengaluru,Mysuru,-5\nR4,Bengaluru,Mysuru,5\nR4,Bengaluru,Mysuru,6\n")
    msgs = " | ".join(e["message"] for e in rep["errors"])
    assert "Unknown stop" in msgs and "negative" in msgs and "Duplicate" in msgs
    assert rep["duplicate_rows"] == 1 and not rep["can_commit"]
    assert rep["valid_rows"] == 1


def test_bad_times_and_days():
    rep = run("schedules", "service_no,departure_time,arrival_time,operating_days\nS1,25:00,08:00,Daily\nS1,07:00,07:00,Daily\nS1,07:00,10:00,Funday\nS1,06:00,09:00,\"Mon,Tue\"\n")
    fields = {e["field"] for e in rep["errors"]}
    assert {"departure_time", "arrival_time", "operating_days"} <= fields


def test_invalid_fare():
    rep = run("fares", "service_no,amount_inr\nS1,0\nS1,abc\n")
    assert rep["error_count"] >= 2


def test_route_stop_sequence_and_endpoints():
    bad = run("route_stops", "route_code,stop_name,sequence,offset_minutes\nR1,Bengaluru,1,0\nR1,Mysuru,3,100\n")
    assert not bad["can_commit"]
    wrong_end = run("route_stops", "route_code,stop_name,sequence,offset_minutes\nR1,Bengaluru,1,0\nR1,Mandya,2,100\n")
    assert any("last stop" in e["message"] for e in wrong_end["errors"])
    ok = run("route_stops", "route_code,stop_name,sequence,distance_from_start_km,offset_minutes\nR1,Bengaluru,1,0,0\nR1,Mandya,2,90,100\nR1,Mysuru,3,145,150\n")
    assert ok["can_commit"]
    decreasing = run("route_stops", "route_code,stop_name,sequence,offset_minutes\nR1,Bengaluru,1,0\nR1,Mandya,2,100\nR1,Mysuru,3,50\n")
    assert any("decreases" in e["message"] for e in decreasing["errors"])


def test_stop_coordinate_rules():
    rep = run("stops", "name,latitude,longitude\nA,95,70\nB,12,\nC,12.5,76.5\n")
    assert rep["error_rows"] == 2 and rep["valid_rows"] == 1


def test_malformed_csv_raises_friendly_error():
    import pytest
    with pytest.raises(ValueError):
        parse_csv(b"a,b\n1,2,3,4\n")
