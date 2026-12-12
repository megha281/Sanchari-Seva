from datetime import date, timedelta


def test_booking_request_is_recorded_and_only_visible_to_admin(client, admin):
    payload = {
        "passenger_name": "  Asha Rao  ",
        "phone": "+91 98765 43210",
        "source": "Bengaluru",
        "destination": "Mysuru",
        "travel_date": (date.today() + timedelta(days=1)).isoformat(),
        "passenger_count": 2,
        "selected_seats": ["1A", "1C"],
    }

    created = client.post("/api/booking-requests", json=payload)
    assert created.status_code == 201
    result = created.json()
    assert result["request_id"] > 0
    assert result["status"] == "pending"
    assert result["selected_seats"] == payload["selected_seats"]

    assert client.get("/api/admin/booking-requests").status_code == 401
    requests = client.get("/api/admin/booking-requests", headers=admin)
    assert requests.status_code == 200
    row = requests.json()["items"][0]
    assert row["id"] == result["request_id"]
    assert row["passenger_name"] == "Asha Rao"
    assert row["phone"] == payload["phone"]
    assert row["source"] == payload["source"] and row["destination"] == payload["destination"]
    assert row["travel_date"] == payload["travel_date"] and row["passenger_count"] == 2
    assert row["selected_seats"] == payload["selected_seats"]
    assert row["status"] == "pending" and row["created_at"]


def test_booking_request_validates_journey_and_contact(client):
    payload = {
        "passenger_name": "Passenger",
        "phone": "1234567890",
        "source": "Bengaluru",
        "destination": "Mysuru",
        "travel_date": (date.today() + timedelta(days=1)).isoformat(),
        "passenger_count": 1,
        "selected_seats": ["1B"],
    }

    same_stop = {**payload, "destination": " bengaluru "}
    assert client.post("/api/booking-requests", json=same_stop).status_code == 422
    invalid_phone = {**payload, "phone": "123"}
    assert client.post("/api/booking-requests", json=invalid_phone).status_code == 422
    past_date = {**payload, "travel_date": (date.today() - timedelta(days=1)).isoformat()}
    assert client.post("/api/booking-requests", json=past_date).status_code == 422
    too_many = {**payload, "passenger_count": 8}
    assert client.post("/api/booking-requests", json=too_many).status_code == 422
    wrong_seat_count = {**payload, "passenger_count": 2}
    assert client.post("/api/booking-requests", json=wrong_seat_count).status_code == 422


def test_booking_request_rejects_seats_outside_sample_map(client):
    payload = {
        "passenger_name": "Passenger",
        "phone": "1234567890",
        "source": "Bengaluru",
        "destination": "Mysuru",
        "travel_date": (date.today() + timedelta(days=1)).isoformat(),
        "passenger_count": 1,
        "selected_seats": ["11H"],
    }
    assert client.post("/api/booking-requests", json=payload).status_code == 422


def test_booking_request_accepts_seven_seats_including_rear_row(client):
    payload = {
        "passenger_name": "Passenger",
        "phone": "1234567890",
        "source": "Bengaluru",
        "destination": "Mysuru",
        "travel_date": (date.today() + timedelta(days=1)).isoformat(),
        "passenger_count": 7,
        "selected_seats": ["1A", "1B", "1C", "1D", "1E", "11A", "11G"],
    }

    response = client.post("/api/booking-requests", json=payload)

    assert response.status_code == 201
    assert response.json()["selected_seats"] == payload["selected_seats"]


def test_booking_request_history_is_private_to_signed_in_passenger(client, passenger, passenger2):
    payload = {
        "passenger_name": "Test User",
        "phone": "1234567890",
        "source": "Bengaluru",
        "destination": "Mysuru",
        "travel_date": (date.today() + timedelta(days=1)).isoformat(),
        "passenger_count": 1,
        "selected_seats": ["11G"],
    }

    created = client.post("/api/booking-requests", json=payload, headers=passenger)
    assert created.status_code == 201
    own_history = client.get("/api/me/booking-requests", headers=passenger)
    other_history = client.get("/api/me/booking-requests", headers=passenger2)

    assert own_history.status_code == 200
    assert len(own_history.json()["items"]) == 1
    assert own_history.json()["items"][0]["source"] == "Bengaluru"
    assert own_history.json()["items"][0]["selected_seats"] == ["11G"]
    assert own_history.json()["items"][0]["status"] == "pending"
    assert other_history.json()["items"] == []
    assert client.get("/api/me/booking-requests").status_code == 401


def test_init_db_adds_seat_column_to_existing_booking_requests_table():
    from sqlalchemy import inspect

    from app.database.session import engine, init_db

    with engine.begin() as connection:
        connection.exec_driver_sql("DROP TABLE booking_requests")
        connection.exec_driver_sql(
            "CREATE TABLE booking_requests ("
            "id INTEGER PRIMARY KEY, passenger_name VARCHAR(100) NOT NULL, phone VARCHAR(20) NOT NULL, "
            "source VARCHAR(120) NOT NULL, destination VARCHAR(120) NOT NULL, travel_date VARCHAR(10) NOT NULL, "
            "passenger_count INTEGER NOT NULL, status VARCHAR(20) NOT NULL, created_at DATETIME NOT NULL)"
        )

    init_db()
    columns = {column["name"] for column in inspect(engine).get_columns("booking_requests")}
    assert "selected_seats_json" in columns
    assert "user_id" in columns
