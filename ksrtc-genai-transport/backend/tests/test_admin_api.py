import pytest

ADMIN_GETS = ["/api/admin/overview", "/api/admin/imports", "/api/admin/quality", "/api/admin/export/stops", "/api/admin/export-all",
              "/api/admin/template/stops", "/api/analytics/quality"]
ADMIN_WRITES = [("post", "/api/admin/stops", {"name": "X"}), ("put", "/api/admin/stops/1", {"name": "X"}), ("delete", "/api/admin/stops/1", None),
                ("post", "/api/admin/routes", {}), ("delete", "/api/admin/routes/1", None), ("post", "/api/admin/services", {}),
                ("post", "/api/admin/schedules", {}), ("post", "/api/admin/fares", {}), ("delete", "/api/admin/fares/1", None),
                ("post", "/api/admin/import/preview", {"entity": "stops", "content": "name\nX"}),
                ("post", "/api/admin/import/commit", {"entity": "stops", "content": "name\nX"})]


@pytest.mark.parametrize("path", ADMIN_GETS)
def test_admin_get_requires_admin(client, seeded, passenger, path):
    assert client.get(path).status_code == 401
    assert client.get(path, headers=passenger).status_code == 403


@pytest.mark.parametrize("method,path,body", ADMIN_WRITES)
def test_admin_write_requires_admin(client, seeded, passenger, method, path, body):
    kw = {"json": body} if body is not None else {}
    assert getattr(client, method)(path, **kw).status_code == 401
    assert getattr(client, method)(path, headers=passenger, **kw).status_code == 403


def test_admin_can_read(client, seeded, admin):
    for p in ADMIN_GETS:
        assert client.get(p, headers=admin).status_code == 200, p
    assert client.get("/api/admin/overview", headers=admin).json()["dataset"]["counts"]["routes"] == 12


def test_stop_crud_and_conflicts(client, seeded, admin):
    r = client.post("/api/admin/stops", json={"name": "Test Town", "latitude": 12.5, "longitude": 76.5}, headers=admin)
    assert r.status_code == 201
    sid = r.json()["id"]
    assert client.post("/api/admin/stops", json={"name": "Test Town"}, headers=admin).status_code == 409
    assert client.post("/api/admin/stops", json={"name": "Bad", "latitude": 99, "longitude": 0}, headers=admin).status_code == 422
    assert client.put(f"/api/admin/stops/{sid}", json={"name": "Test Town 2"}, headers=admin).json()["name"] == "Test Town 2"
    assert client.delete(f"/api/admin/stops/{sid}", headers=admin).status_code == 204
    bengaluru = client.get("/api/stops", params={"q": "Bengaluru"}).json()["items"][0]["id"]
    assert client.delete(f"/api/admin/stops/{bengaluru}", headers=admin).status_code == 409  # still used by routes


def test_admin_changes_appear_in_search_and_analytics(client, seeded, admin):
    stops = {s["name"]: s["id"] for s in client.get("/api/stops", params={"page_size": 200}).json()["items"]}
    body = {"code": "R-TEST", "source_stop_id": stops["Mysuru"], "destination_stop_id": stops["Mandya"], "distance_km": 45,
            "stops": [{"stop_id": stops["Mysuru"], "distance_from_start_km": 0, "offset_minutes": 0},
                      {"stop_id": stops["Mandya"], "distance_from_start_km": 45, "offset_minutes": 60}]}
    r = client.post("/api/admin/routes", json=body, headers=admin)
    assert r.status_code == 201, r.text
    s = client.post("/api/admin/services", json={"service_no": "T-1", "name": "Test", "route_id": r.json()["id"], "service_type": "Express"}, headers=admin)
    assert s.status_code == 201
    assert client.post("/api/admin/schedules", json={"service_id": s.json()["id"], "departure_time": "08:00", "arrival_time": "09:05"}, headers=admin).status_code == 201
    assert client.post("/api/admin/schedules", json={"service_id": s.json()["id"], "departure_time": "8:00", "arrival_time": "09:05"}, headers=admin).status_code == 409
    assert client.post("/api/admin/schedules", json={"service_id": s.json()["id"], "departure_time": "99:00", "arrival_time": "09:05"}, headers=admin).status_code == 422
    res = client.get("/api/search", params={"source": "Mysuru", "destination": "Mandya"}).json()
    t1 = [x for x in res["items"] if x["service_no"] == "T-1"]
    assert len(t1) == 1 and t1[0]["duration_min"] == 65 and t1[0]["departure"] == "08:00"
    assert client.get("/api/analytics/overview").json()["kpis"]["total_routes"] == 13
    assert client.delete(f"/api/admin/routes/{r.json()['id']}", headers=admin).status_code == 204
    assert client.get("/api/analytics/overview").json()["kpis"]["total_services"] == 34


def test_route_validation_rules(client, seeded, admin):
    st = {s["name"]: s["id"] for s in client.get("/api/stops", params={"page_size": 200}).json()["items"]}
    bad = {"code": "R-BAD", "source_stop_id": st["Mysuru"], "destination_stop_id": st["Mandya"],
           "stops": [{"stop_id": st["Mandya"]}, {"stop_id": st["Mysuru"]}]}
    assert client.post("/api/admin/routes", json=bad, headers=admin).status_code == 422
    same = {"code": "R-SAME", "source_stop_id": st["Mysuru"], "destination_stop_id": st["Mysuru"]}
    assert client.post("/api/admin/routes", json=same, headers=admin).status_code == 422


def test_import_preview_commit_and_rejection(client, seeded, admin):
    good = "name,latitude,longitude\nNew Stop,12.1,76.1\nBengaluru,12.9716,77.5946\n"
    pv = client.post("/api/admin/import/preview", json={"entity": "stops", "content": good}, headers=admin).json()
    assert pv["can_commit"] and pv["will_create"] == 1 and pv["will_update"] == 1
    before = client.get("/api/stops", params={"page_size": 200}).json()["total"]
    assert before == 35  # preview wrote nothing
    ok = client.post("/api/admin/import/commit", json={"entity": "stops", "filename": "s.csv", "content": good}, headers=admin)
    assert ok.status_code == 200 and ok.json()["created"] == 1
    assert client.get("/api/stops", params={"page_size": 200}).json()["total"] == 36
    bad = "name,latitude,longitude\nFine Stop,12.1,76.1\nBroken,999,76.1\n"
    r = client.post("/api/admin/import/commit", json={"entity": "stops", "filename": "bad.csv", "content": bad}, headers=admin)
    assert r.status_code == 422
    assert client.get("/api/stops", params={"q": "Fine Stop"}).json()["total"] == 0  # nothing imported
    hist = client.get("/api/admin/imports", headers=admin).json()["items"]
    assert hist[0]["status"] == "rejected" and any(h["status"] == "committed" for h in hist)
    assert client.post("/api/admin/import/preview", json={"entity": "bogus", "content": "a"}, headers=admin).status_code == 422
    assert client.post("/api/admin/import/preview", json={"entity": "stops", "content": "a,b\n1,2,3,4\n"}, headers=admin).status_code == 422


def test_export_roundtrip(client, seeded, admin):
    csv_text = client.get("/api/admin/export/services", headers=admin).text
    assert csv_text.splitlines()[0] == "service_no,name,route_code,service_type,is_demo"
    r = client.post("/api/admin/import/preview", json={"entity": "services", "content": csv_text}, headers=admin).json()
    assert r["can_commit"] and r["will_update"] == 34


def test_quality_report_on_demo_data(client, seeded, admin):
    q = client.get("/api/admin/quality", headers=admin).json()
    assert q["summary"]["errors"] == 0 and q["records_checked"] > 100
    assert any(c["id"] == "demo_records" and c["count"] > 0 for c in q["checks"])
