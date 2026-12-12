from datetime import date

from app.services.assistant import Assistant, extract_rules, parse_after, parse_when, reply_is_grounded
from app.services.gemini_service import GeminiService, GeminiUnavailable
from tests.helpers import catalog_from_csv

TODAY = date(2026, 10, 28)  # a Wednesday
DS = {"is_demo": True, "counts": {"routes": 12, "services": 34, "stops": 35, "schedules": 90}}


class NoKey(GeminiService):
    def __init__(self):
        super().__init__(None)


class Fake(GeminiService):
    def __init__(self, text=None, fail=False):
        super().__init__("test-key")
        self.text, self.fail = text, fail

    def extract(self, message, hints):
        raise GeminiUnavailable("gemini_error")

    def answer(self, question, facts, history):
        if self.fail:
            raise GeminiUnavailable("gemini_error")
        return self.text


def chat(a, msg, sid="s1"):
    cat, _ = catalog_from_csv()
    return a.chat(msg, sid, cat, DS, today=TODAY)


def test_missing_key_uses_labelled_database_mode():
    r = chat(Assistant(NoKey()), "How can I travel from Bangalore to Mangalore?")
    assert r["mode"] == "database" and r["fallback_reason"] == "no_api_key"
    assert "not configured" in r["notice"] and r["cards"] and "DEMO-" in r["cards"][0]["legs"][0]["service_no"]


def test_followups_use_context():
    a = Assistant(NoKey())
    chat(a, "Services from Bengaluru to Mysuru")
    r = chat(a, "Which option has the shortest recorded journey duration?")
    assert r["context"]["source"] == "Bengaluru" and r["context"]["destination"] == "Mysuru"
    assert r["intent"] == "shortest" and len(r["cards"]) <= 3 and "shortest recorded" in r["reply"]
    r = chat(a, "What stops are included on this route?")
    assert r["route"] and r["route"]["stops"][0]["name"] == "Bengaluru" and "Srirangapatna" in r["reply"]
    r = chat(a, "what about Mangaluru?")
    assert r["context"] == {"source": "Bengaluru", "destination": "Mangaluru", "period": None, "date": None}


def test_clarifying_question_when_destination_missing():
    r = chat(Assistant(NoKey()), "I want to go from Bengaluru")
    assert r["clarification"] and "Where would you like to go" in r["reply"] and r["cards"] == []


def test_unknown_place_never_invents_services():
    r = chat(Assistant(NoKey()), "buses from Bengaluru to Atlantis")
    assert r["cards"] == []


def test_no_direct_service_offers_transfer_labelled():
    r = chat(Assistant(NoKey()), "Services from Bengaluru to Udupi")
    assert r["cards"] and r["cards"][0]["kind"] == "transfer" and "not guaranteed" in r["reply"]


def test_morning_filter_and_date():
    r = chat(Assistant(NoKey()), "services from Bengaluru to Mysuru tomorrow morning")
    assert r["context"]["period"] == "morning" and r["context"]["date"] == "2026-10-29"
    assert all(5 <= int(c["departure"][:2]) < 12 for c in r["cards"])


def test_gemini_answer_used_only_when_grounded():
    good = "The earliest option is DEMO-BEN-MYS-01 at 06:00."
    r = chat(Assistant(Fake(good)), "services from Bengaluru to Mysuru")
    assert r["mode"] == "gemini" and r["reply"] == good
    bad = "Take DEMO-BEN-MYS-99 departing 03:33 for ₹9."
    r = chat(Assistant(Fake(bad)), "services from Bengaluru to Mysuru")
    assert r["mode"] == "database" and r["fallback_reason"] == "validation_failed"


def test_gemini_failure_falls_back():
    r = chat(Assistant(Fake(fail=True)), "services from Bengaluru to Mysuru")
    assert r["mode"] == "database" and r["fallback_reason"] == "gemini_error" and r["cards"]


def test_alternative_excludes_already_shown():
    a = Assistant(NoKey())
    chat(a, "services from Bengaluru to Mangaluru")
    r = chat(a, "show me an alternative route")
    shown_first = {c["id"] for c in chat(Assistant(NoKey()), "services from Bengaluru to Mangaluru")["cards"]}
    assert not ({c["id"] for c in r["cards"]} & shown_first)


def test_parsers():
    assert parse_when("tomorrow", TODAY) == date(2026, 10, 29)
    assert parse_when("on friday", TODAY) == date(2026, 10, 30)
    assert parse_after("buses after 6 pm") == 18 * 60
    assert parse_after("leaving after 18:30") == 18 * 60 + 30
    cat, ids = catalog_from_csv()
    ex = extract_rules("to Mysuru from Bengaluru", cat, {}, TODAY)
    assert ex["source_id"] == ids["Bengaluru"] and ex["dest_id"] == ids["Mysuru"]


def test_grounding_checker():
    facts = {"results": [{"departure": "06:00", "legs": [{"service_no": "DEMO-A-B-01", "fare_inr": 120.0}]}]}
    assert reply_is_grounded("DEMO-A-B-01 leaves at 06:00 for ₹120", facts)
    assert not reply_is_grounded("It leaves at 07:00", facts)
    assert not reply_is_grounded("Fare is ₹130", facts)
