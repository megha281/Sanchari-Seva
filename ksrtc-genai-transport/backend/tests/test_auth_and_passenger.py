def test_register_login_me_logout(client):
    r = client.post("/api/auth/register", json={"email": "New@Example.com", "name": "New", "phone": "+91 98765 43210", "password": "Secret123"})
    assert r.status_code == 201 and r.json()["user"]["role"] == "passenger" and r.json()["user"]["email"] == "new@example.com"
    assert r.json()["user"]["phone"] == "+91 98765 43210"
    h = {"Authorization": f"Bearer {r.json()['access_token']}"}
    assert client.get("/api/auth/me", headers=h).json()["name"] == "New"
    assert client.post("/api/auth/logout", headers=h).status_code == 204
    assert client.get("/api/auth/me", headers=h).status_code == 401  # token invalidated


def test_password_is_hashed_and_validated(client):
    client.post("/api/auth/register", json={"email": "a@b.co", "name": "A", "phone": "1234567890", "password": "Secret123"})
    from sqlalchemy import select
    from app.database.session import SessionLocal
    from app.models import User
    with SessionLocal() as db:
        u = db.scalar(select(User))
        assert "Secret123" not in u.password_hash and u.password_hash.startswith("scrypt$")
    assert client.post("/api/auth/register", json={"email": "a@b.co", "name": "A", "phone": "1234567890", "password": "Secret123"}).status_code == 409
    assert client.post("/api/auth/register", json={"email": "x@y.co", "name": "A", "password": "short"}).status_code == 422
    assert client.post("/api/auth/register", json={"email": "x@y.co", "name": "A", "password": "onlyletters"}).status_code == 422
    assert client.post("/api/auth/register", json={"email": "bad", "name": "A", "password": "Secret123"}).status_code == 422
    assert client.post("/api/auth/register", json={"email": "required@example.com", "name": "A", "password": "Secret123"}).status_code == 422
    assert client.post("/api/auth/register", json={"email": "invalid@example.com", "name": "A", "phone": "123", "password": "Secret123"}).status_code == 422
    assert client.post("/api/auth/login", json={"email": "a@b.co", "password": "wrong"}).status_code == 401


def test_registration_cannot_create_admin(client):
    r = client.post("/api/auth/register", json={"email": "z@z.co", "name": "Z", "phone": "1234567890", "password": "Secret123", "role": "admin"})
    assert r.json()["user"]["role"] == "passenger"


def test_saved_routes_are_private(client, passenger, passenger2):
    r = client.post("/api/me/saved-routes", json={"source": "Bengaluru", "destination": "Mysuru"}, headers=passenger)
    assert r.status_code == 201
    sid = r.json()["id"]
    assert client.post("/api/me/saved-routes", json={"source": "Bengaluru", "destination": "Mysuru"}, headers=passenger).json()["id"] == sid
    assert client.get("/api/me/saved-routes", headers=passenger2).json()["items"] == []
    assert client.delete(f"/api/me/saved-routes/{sid}", headers=passenger2).status_code == 404
    assert client.delete(f"/api/me/saved-routes/{sid}", headers=passenger).status_code == 204
    assert client.get("/api/me/saved-routes").status_code == 401


def test_recent_searches_and_preferences(client, passenger):
    for d in ("Mysuru", "Hubballi"):
        client.post("/api/me/recent-searches", json={"source": "Bengaluru", "destination": d}, headers=passenger)
    items = client.get("/api/me/recent-searches", headers=passenger).json()["items"]
    assert [i["destination"] for i in items] == ["Hubballi", "Mysuru"]
    assert client.delete("/api/me/recent-searches", headers=passenger).status_code == 204
    p = {"preferred_period": "morning", "direct_only": True, "ranking": "cheapest", "max_duration_min": 400}
    assert client.put("/api/me/preferences", json=p, headers=passenger).json() == p
    assert client.get("/api/me/preferences", headers=passenger).json() == p
    assert client.put("/api/me/preferences", json={"ranking": "nope"}, headers=passenger).status_code == 422
