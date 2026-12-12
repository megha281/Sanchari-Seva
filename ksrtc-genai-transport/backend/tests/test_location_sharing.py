from datetime import datetime, timedelta, timezone

from app.database.session import SessionLocal
from app.models import LocationShareSession, Route, Stop


def _route():
    with SessionLocal() as db:
        start = Stop(name="Share Start")
        end = Stop(name="Share End")
        db.add_all([start, end])
        db.flush()
        db.add(Route(code="R1", source_stop_id=start.id, destination_stop_id=end.id))
        db.commit()


def _start(client, bus_number="KA01AB1234", route_code="R1"):
    response = client.post("/api/location-sharing/sessions", json={
        "bus_number": bus_number,
        "route_code": route_code,
    })
    assert response.status_code == 201, response.text
    return response.json()


def _share_location(client, session, latitude=12.0, longitude=77.0, observed_at=None, source="gps"):
    return client.post(
        f"/api/location-sharing/sessions/{session['session_id']}/location",
        headers={"Authorization": f"Bearer {session['token']}"},
        json={
            "latitude": latitude,
            "longitude": longitude,
            "observed_at": (observed_at or datetime.now(timezone.utc)).isoformat(),
            "source": source,
        },
    )


def test_location_is_shared_without_user_details_and_scoped_to_bus_and_route(client):
    _route()
    response = client.post("/api/location-sharing/sessions", json={
        "bus_number": "KA01AB1234",
        "route_code": "R1",
    })
    assert response.status_code == 201, response.text
    assert response.headers["cache-control"] == "no-store"
    session = response.json()
    response = _share_location(client, session)
    assert response.status_code == 200, response.text

    by_bus = client.get("/api/location-sharing/latest", params={"bus_number": "KA01AB1234"}).json()
    by_route = client.get("/api/location-sharing/latest", params={"route_code": "R1"}).json()
    assert by_bus["status"] == by_route["status"] == "live"
    assert by_bus["location"]["latitude"] == 12.0
    assert by_bus["location"]["source"] == "gps"
    assert "email" not in by_bus["location"]
    assert "name" not in by_bus["location"]
    assert "token" not in by_bus["location"]
    assert "session_id" not in by_bus["location"]
    assert client.get("/api/location-sharing/latest", params={"bus_number": "OTHER"}).json() == {
        "status": "no_location_available",
        "location": None,
    }


def test_an_independent_client_can_track_without_the_sharing_token(client):
    from fastapi.testclient import TestClient

    from app.main import app

    _route()
    session = _start(client)
    assert _share_location(client, session).status_code == 200

    with TestClient(app) as tracking_client:
        response = tracking_client.get(
            "/api/location-sharing/latest",
            params={"bus_number": session["bus_number"]},
        )

    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "live"
    assert data["location"]["latitude"] == 12.0
    assert "token" not in data["location"]


def test_location_session_requires_capability_token_and_valid_coordinates(client):
    _route()
    session = _start(client)
    path = f"/api/location-sharing/sessions/{session['session_id']}/location"
    body = {
        "latitude": 12,
        "longitude": 77,
        "observed_at": datetime.now(timezone.utc).isoformat(),
        "source": "gps",
    }
    assert client.post(path, json=body).status_code == 401
    assert client.post(path, headers={"Authorization": "Bearer wrong"}, json=body).status_code == 404
    assert _share_location(client, session, latitude=91).status_code == 422
    assert _share_location(client, session, longitude=181).status_code == 422
    assert _share_location(
        client,
        session,
        observed_at=datetime.now(timezone.utc) - timedelta(minutes=3),
    ).status_code == 422


def test_stop_clears_location_and_rejects_later_updates(client):
    _route()
    session = _start(client)
    assert _share_location(client, session).status_code == 200
    stopped = client.post(
        f"/api/location-sharing/sessions/{session['session_id']}/stop",
        headers={"Authorization": f"Bearer {session['token']}"},
    )
    assert stopped.status_code == 204
    assert client.get(
        "/api/location-sharing/latest", params={"bus_number": session["bus_number"]}
    ).json()["status"] == "sharing_unavailable"
    assert _share_location(client, session).status_code == 409

    with SessionLocal() as db:
        row = db.get(LocationShareSession, session["session_id"])
        assert row.status == "stopped"
        assert row.latitude is None
        assert row.longitude is None


def test_expired_location_is_stale_and_inactive_sharing_is_not_visible(client):
    _route()
    session = _start(client)
    assert _share_location(
        client,
        session,
        observed_at=datetime.now(timezone.utc) - timedelta(seconds=100),
    ).status_code == 200
    stale = client.get(
        "/api/location-sharing/latest", params={"bus_number": session["bus_number"]}
    ).json()
    assert stale["status"] == "stale"
    assert stale["location"]["latitude"] == 12.0

    with SessionLocal() as db:
        row = db.get(LocationShareSession, session["session_id"])
        row.expires_at = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(seconds=1)
        db.commit()
    expired = client.get(
        "/api/location-sharing/latest", params={"bus_number": session["bus_number"]}
    ).json()
    assert expired == {"status": "sharing_unavailable", "location": None}
    stopped = client.post(
        f"/api/location-sharing/sessions/{session['session_id']}/stop",
        headers={"Authorization": f"Bearer {session['token']}"},
    )
    assert stopped.status_code == 204


def test_only_one_search_identifier_is_required(client):
    assert client.get("/api/location-sharing/latest").status_code == 422
    assert client.get("/api/location-sharing/latest", params={
        "bus_number": "BUS1",
        "route_code": "R1",
    }).status_code == 422


def test_route_search_returns_most_recent_location_not_newest_session(client):
    _route()
    older_session = _start(client, "KA01AA1111")
    newer_session = _start(client, "KA01BB2222")
    assert _share_location(
        client,
        newer_session,
        latitude=13.0,
        observed_at=datetime.now(timezone.utc) - timedelta(seconds=50),
    ).status_code == 200
    assert _share_location(
        client,
        older_session,
        latitude=14.0,
        observed_at=datetime.now(timezone.utc) - timedelta(seconds=10),
    ).status_code == 200

    response = client.get("/api/location-sharing/latest", params={"route_code": "R1"}).json()
    assert response["location"]["bus_number"] == older_session["bus_number"]
    assert response["location"]["latitude"] == 14.0


def test_active_location_is_not_removed_due_to_old_session_creation_time(client):
    _route()
    session = _start(client)
    assert _share_location(client, session).status_code == 200
    with SessionLocal() as db:
        row = db.get(LocationShareSession, session["session_id"])
        row.created_at = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(hours=25)
        row.expires_at = datetime.now(timezone.utc).replace(tzinfo=None) + timedelta(minutes=5)
        db.commit()

    response = client.get(
        "/api/location-sharing/latest", params={"bus_number": session["bus_number"]}
    ).json()
    assert response["status"] == "live"
    assert response["location"]["latitude"] == 12.0


def test_start_rejects_unknown_route(client):
    response = client.post("/api/location-sharing/sessions", json={
        "bus_number": "KA01AB1234",
        "route_code": "UNKNOWN",
    })
    assert response.status_code == 422
