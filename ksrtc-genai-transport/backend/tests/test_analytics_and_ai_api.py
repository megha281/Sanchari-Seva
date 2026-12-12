from app.services.gemini_service import GeminiService, GeminiUnavailable


def test_analytics_endpoints_match_database(client, seeded):
    o = client.get("/api/analytics/overview").json()
    assert o["kpis"] == {"total_routes": 12, "total_services": 34, "total_stops": 35, "total_schedules": 90, "service_types": 5,
                         "services_with_fare": 20, "demo_routes": 12}
    assert o["data_source"]["is_demo"] is True and "not passenger demand" in o["data_source"]["note"]
    s = client.get("/api/analytics/schedules").json()
    assert sum(p["count"] for p in s["by_period"]) == 90
    f = client.get("/api/analytics/schedules", params={"service_type": "Airavat", "period": "night"}).json()
    assert sum(p["count"] for p in f["by_period"]) == f["by_period"][3]["count"] > 0
    r = client.get("/api/analytics/routes").json()
    assert len(r["table"]) == 12 and r["most_represented"]
    h = client.get("/api/analytics/history").json()
    assert h["passenger_demand_available"] is False and h["dataset_change_timeline"]


def test_analytics_export_and_empty_filter(client, seeded):
    r = client.get("/api/analytics/export/route_table")
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/csv")
    assert client.get("/api/analytics/export/nope").status_code == 404
    e = client.get("/api/analytics/overview", params={"source": "Nowhere"}).json()
    assert e["kpis"]["total_routes"] == 0


def test_chat_without_key_is_labelled_database_mode(client, seeded):
    r = client.post("/api/ai/chat", json={"message": "How can I travel from Bengaluru to Mangaluru?", "session_id": "session-0001"})
    assert r.status_code == 200
    b = r.json()
    assert b["mode"] == "database" and b["fallback_reason"] == "no_api_key" and "not configured" in b["notice"]
    assert b["cards"] and all(c["legs"][0]["service_no"].startswith("DEMO-") for c in b["cards"])


def test_chat_followup_uses_session_context(client, seeded):
    sid = "session-0002"
    client.post("/api/ai/chat", json={"message": "Services from Bengaluru to Mysuru", "session_id": sid})
    r = client.post("/api/ai/chat", json={"message": "What stops are included on this route?", "session_id": sid}).json()
    assert r["route"]["stops"][0]["name"] == "Bengaluru"


def test_chat_input_validation(client, seeded):
    assert client.post("/api/ai/chat", json={"message": "", "session_id": "session-0003"}).status_code == 422
    assert client.post("/api/ai/chat", json={"message": "x" * 600, "session_id": "session-0003"}).status_code == 422
    assert client.post("/api/ai/chat", json={"message": "hi", "session_id": "bad id!"}).status_code == 422


def test_chat_rate_limit(client, seeded):
    codes = [client.post("/api/ai/chat", json={"message": "hello", "session_id": "session-0004"}).status_code for _ in range(8)]
    assert codes[:6] == [200] * 6 and 429 in codes[6:]


def test_gemini_failure_falls_back(client, seeded):
    from app.api import ai
    from app.services.assistant import Assistant

    class Broken(GeminiService):
        def __init__(self):
            super().__init__("fake-key")

        def extract(self, message, hints):
            raise GeminiUnavailable("gemini_error")

        def answer(self, question, facts, history):
            raise GeminiUnavailable("gemini_error")

    ai._assistant = Assistant(Broken())
    b = client.post("/api/ai/chat", json={"message": "services from Bengaluru to Mysuru", "session_id": "session-0005"}).json()
    assert b["mode"] == "database" and b["fallback_reason"] == "gemini_error" and b["cards"]


def test_gemini_reply_with_invented_facts_is_discarded(client, seeded):
    from app.api import ai
    from app.services.assistant import Assistant

    class Liar(GeminiService):
        def __init__(self):
            super().__init__("fake-key")

        def answer(self, question, facts, history):
            return "A bus leaves at 03:17 for Rs 5."

    ai._assistant = Assistant(Liar())
    b = client.post("/api/ai/chat", json={"message": "services from Bengaluru to Mysuru", "session_id": "session-0006"}).json()
    assert b["mode"] == "database" and b["fallback_reason"] == "validation_failed"


def test_suggestions_and_docs(client, seeded):
    s = client.get("/api/ai/suggestions").json()
    assert s["gemini_configured"] is False and s["examples"]
    assert client.get("/api/openapi.json").status_code in (200, 404)
