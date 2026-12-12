def test_meta_reports_demo_and_gemini_status(client, seeded):
    m = client.get("/api/meta").json()
    assert m["is_demo"] is True and m["gemini"]["configured"] is False and "illustrative" in m["demo_notice"].lower()
    assert m["popular_destinations"] and m["featured_routes"]


def test_suggest_handles_aliases(client, seeded):
    names = [i["name"] for i in client.get("/api/stops/suggest", params={"q": "mysore"}).json()["items"]]
    assert names[0] == "Mysuru"


def test_search_results_come_from_database(client, seeded):
    r = client.get("/api/search", params={"source": "Bengaluru", "destination": "Mysuru", "page_size": 100})
    assert r.status_code == 200
    body = r.json()
    assert body["total"] >= 10 and body["dataset"]["is_demo"] is True
    first = body["results"] if "results" in body else body["items"]
    assert first[0]["service_no"].startswith("DEMO-") and first[0]["intermediate_stops"]
    assert [x["departure"] for x in first] == sorted(x["departure"] for x in first)


def test_search_sort_duration_and_fare_missing_is_null(client, seeded):
    r = client.get("/api/search", params={"source": "Bengaluru", "destination": "Hubballi", "sort": "duration", "page_size": 50}).json()
    items = r["items"]
    durs = [x["duration_min"] for x in items]
    assert durs == sorted(durs)
    assert all(x["fare_inr"] is None and x["fare_note"] for x in items)  # no Hubballi fares in the dataset


def test_search_period_and_date_filters(client, seeded):
    r = client.get("/api/search", params={"source": "Bengaluru", "destination": "Mysuru", "period": "morning", "date": "2026-11-02", "page_size": 100}).json()
    assert r["items"] and all(5 <= int(x["departure"][:2]) < 12 for x in r["items"])
    r2 = client.get("/api/search", params={"source": "Bengaluru", "destination": "Mangaluru", "date": "2026-11-02", "page_size": 100}).json()  # a Monday
    assert not any(x["service_no"].endswith("-04") for x in r2["items"])  # sleeper runs Fri-Sun only


def test_partial_route_search_uses_intermediate_stops(client, seeded):
    r = client.get("/api/search", params={"source": "Mandya", "destination": "Mysuru", "page_size": 100}).json()
    assert r["total"] > 0 and all(x["source"] == "Mandya" for x in r["items"])


def test_invalid_queries(client, seeded):
    assert client.get("/api/search", params={"source": "Atlantis", "destination": "Mysuru"}).status_code == 422
    assert client.get("/api/search", params={"source": "Mysuru", "destination": "Mysuru"}).status_code == 422
    assert client.get("/api/search", params={"source": "Bengaluru", "destination": "Mysuru", "date": "31-12-2026"}).status_code == 422
    assert client.get("/api/search", params={"source": "Bengaluru", "destination": "Mysuru", "after": "25:99"}).status_code == 422
    assert client.get("/api/search", params={"source": "Bengaluru"}).status_code == 422
    assert client.get("/api/search", params={"source": "Bengaluru", "destination": "Mysuru", "sort": "bogus"}).status_code == 422


def test_no_results_is_empty_not_error(client, seeded):
    r = client.get("/api/search", params={"source": "Udupi", "destination": "Hubballi"})
    assert r.status_code == 200 and r.json()["total"] == 0


def test_planner_endpoint_is_removed(client):
    assert client.get("/api/plan").status_code == 404


def test_route_endpoints(client, seeded):
    routes = client.get("/api/routes", params={"q": "Mysuru"}).json()
    assert routes["total"] >= 2
    rid = next(r["id"] for r in routes["items"] if r["source"] == "Bengaluru" and r["destination"] == "Mysuru")
    d = client.get(f"/api/routes/{rid}").json()
    assert [s["name"] for s in d["stops"]][0] == "Bengaluru" and d["map_available"] is True and d["services"]
    assert client.get("/api/routes/999999").status_code == 404


def test_info_listings_paginate(client, seeded):
    p1 = client.get("/api/schedules", params={"page_size": 10}).json()
    assert len(p1["items"]) == 10 and p1["total"] == 90
    assert client.get("/api/fares").json()["total"] == 20
    assert client.get("/api/service-types").json()["items"]
