import os
import tempfile

_TMP = tempfile.mkdtemp(prefix="ksrtc-test-")
os.environ["DATABASE_URL"] = f"sqlite:///{_TMP}/test.db"
os.environ["SECRET_KEY"] = "test-secret-key-for-pytest-only-0123456789"
os.environ["GEMINI_API_KEY"] = ""          # tests must never call the real Gemini API
os.environ["APP_ENV"] = "test"
os.environ["CHAT_RATE_LIMIT_PER_MINUTE"] = "6"
os.environ["AUTH_RATE_LIMIT_PER_MINUTE"] = "50"

import pytest  # noqa: E402


@pytest.fixture(autouse=True)
def fresh_db():
    from app.api import ai
    from app.core.ratelimit import limiter
    from app.database.session import Base, engine, init_db
    Base.metadata.drop_all(engine)
    init_db()
    limiter.reset()
    ai._assistant = None
    yield


@pytest.fixture
def seeded(fresh_db):
    from app.config import settings
    from app.database.session import SessionLocal
    from app.services.importer import load_directory
    with SessionLocal() as db:
        load_directory(db, settings.demo_dir)


@pytest.fixture
def client():
    from fastapi.testclient import TestClient
    from app.main import app
    with TestClient(app) as c:
        yield c


def _login(client, email, password="Passw0rdTest", role="passenger", name="Test User"):
    from app.core.security import hash_password
    from app.database.session import SessionLocal
    from app.models import User
    with SessionLocal() as db:
        db.add(User(email=email, name=name, password_hash=hash_password(password), role=role))
        db.commit()
    r = client.post("/api/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.fixture
def admin(client):
    return _login(client, "admin@example.com", role="admin", name="Admin")


@pytest.fixture
def passenger(client):
    return _login(client, "rider@example.com")


@pytest.fixture
def passenger2(client):
    return _login(client, "rider2@example.com")
