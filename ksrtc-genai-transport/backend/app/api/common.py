from __future__ import annotations

from datetime import date as date_cls

from fastapi import HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..services.journeys import Catalog
from ..services.timeutil import PERIODS, parse_hhmm


class Page:
    def __init__(self, page: int = Query(1, ge=1), page_size: int = Query(20, ge=1, le=200)):
        self.page, self.size = page, page_size


def paginate(db: Session, stmt, pg: Page, serialize):
    total = db.scalar(select(func.count()).select_from(stmt.order_by(None).subquery())) or 0
    rows = db.scalars(stmt.limit(pg.size).offset((pg.page - 1) * pg.size)).all()
    return {"items": [serialize(r) for r in rows], "total": total, "page": pg.page, "page_size": pg.size}


def paginate_list(items: list, pg: Page):
    return {"items": items[(pg.page - 1) * pg.size: pg.page * pg.size], "total": len(items), "page": pg.page, "page_size": pg.size}


def commit_or_409(db: Session, message: str = "That record conflicts with an existing one."):
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        text = str(exc.orig).lower() if exc.orig else ""
        if "unique" in text:
            raise HTTPException(409, "A record with the same unique value already exists.")
        if "foreign key" in text:
            raise HTTPException(409, "This record is still referenced by other records. Remove or reassign those first.")
        raise HTTPException(409, message)


def parse_query(cat: Catalog, source: str | None, destination: str | None, date: str | None,
                period: str | None, after: str | None, require_both: bool = True):
    """Validate and resolve passenger search inputs; raises 422 with helpful messages."""
    src = cat.resolve_stop(source) if source else None
    dst = cat.resolve_stop(destination) if destination else None
    if require_both and not source:
        raise HTTPException(422, "Enter a starting point.")
    if require_both and not destination:
        raise HTTPException(422, "Enter a destination.")
    if source and src is None:
        raise HTTPException(422, f"'{source}' is not a known stop. Pick a place from the suggestions.")
    if destination and dst is None:
        raise HTTPException(422, f"'{destination}' is not a known stop. Pick a place from the suggestions.")
    if src is not None and src == dst:
        raise HTTPException(422, "Starting point and destination must be different.")
    weekday = None
    if date:
        try:
            weekday = date_cls.fromisoformat(date).weekday()
        except ValueError:
            raise HTTPException(422, "Travel date must be in YYYY-MM-DD format.")
    if period and period not in PERIODS:
        raise HTTPException(422, "Departure period must be morning, afternoon, evening or night.")
    after_min = None
    if after:
        after_min = parse_hhmm(after)
        if after_min is None:
            raise HTTPException(422, "Preferred departure time must be HH:MM.")
    return src, dst, weekday, after_min
