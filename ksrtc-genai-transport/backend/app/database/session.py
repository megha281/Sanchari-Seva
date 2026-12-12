from __future__ import annotations

from pathlib import Path

from sqlalchemy import create_engine, event, inspect, text
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from ..config import settings


class Base(DeclarativeBase):
    pass


_url = settings.database_url
if _url.startswith("sqlite:///"):
    Path(_url.replace("sqlite:///", "", 1)).parent.mkdir(parents=True, exist_ok=True)

engine = create_engine(_url, connect_args={"check_same_thread": False} if _url.startswith("sqlite") else {})

if _url.startswith("sqlite"):
    @event.listens_for(engine, "connect")
    def _sqlite_pragmas(dbapi_conn, _):  # enforce foreign keys in SQLite
        cur = dbapi_conn.cursor()
        cur.execute("PRAGMA foreign_keys=ON")
        cur.close()

SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db():
    """Create all tables (idempotent)."""
    from .. import models  # noqa: F401  (registers tables)
    Base.metadata.create_all(bind=engine)
    tables = set(inspect(engine).get_table_names())
    if "users" in tables:
        user_columns = {column["name"] for column in inspect(engine).get_columns("users")}
        if "phone" not in user_columns:
            with engine.begin() as connection:
                connection.execute(text("ALTER TABLE users ADD COLUMN phone VARCHAR(20)"))
    if "booking_requests" in inspect(engine).get_table_names():
        columns = {column["name"] for column in inspect(engine).get_columns("booking_requests")}
        with engine.begin() as connection:
            if "selected_seats_json" not in columns:
                connection.execute(text(
                    "ALTER TABLE booking_requests ADD COLUMN selected_seats_json TEXT NOT NULL DEFAULT '[]'"
                ))
            if "user_id" not in columns:
                connection.execute(text(
                    "ALTER TABLE booking_requests ADD COLUMN user_id INTEGER REFERENCES users(id) ON DELETE SET NULL"
                ))
