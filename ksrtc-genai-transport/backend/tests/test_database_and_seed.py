from sqlalchemy import func, select

from tests.helpers import rows


def test_init_creates_tables():
    from app.database.session import engine
    from sqlalchemy import inspect
    names = set(inspect(engine).get_table_names())
    assert {"users", "stops", "routes", "route_stops", "services", "schedules", "fares", "saved_routes",
            "recent_searches", "dataset_imports", "dataset_meta"} <= names


def test_seed_matches_csv_and_is_labelled_demo(seeded):
    from app.database.session import SessionLocal
    from app.models import DatasetImport, Fare, Route, Schedule, Service, Stop
    with SessionLocal() as db:
        n = lambda m: db.scalar(select(func.count()).select_from(m))
        assert n(Stop) == len(rows("stops.csv")) and n(Route) == len(rows("routes.csv"))
        assert n(Service) == len(rows("services.csv")) and n(Schedule) == len(rows("schedules.csv"))
        assert n(Fare) == len(rows("fares.csv"))
        assert db.scalar(select(func.count()).select_from(Service).where(Service.is_demo.is_(False))) == 0
        assert n(DatasetImport) == 6


def test_reseeding_is_idempotent(seeded):
    from app.config import settings
    from app.database.session import SessionLocal
    from app.models import Service
    from app.services.importer import load_directory
    with SessionLocal() as db:
        out = load_directory(db, settings.demo_dir)
        assert out["services"]["created"] == 0 and out["services"]["updated"] == len(rows("services.csv"))
        assert db.scalar(select(func.count()).select_from(Service)) == len(rows("services.csv"))


def test_foreign_keys_enforced(seeded):
    import pytest
    from sqlalchemy.exc import IntegrityError
    from app.database.session import SessionLocal
    from app.models import Schedule
    with SessionLocal() as db:
        db.add(Schedule(service_id=999999, departure_time="06:00", arrival_time="09:00"))
        with pytest.raises(IntegrityError):
            db.commit()
