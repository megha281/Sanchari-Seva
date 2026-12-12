from __future__ import annotations

import asyncio
import hashlib
import secrets
from datetime import datetime, timedelta, timezone
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session

from ..core.ratelimit import rate_limit
from ..core.security import bearer
from ..database.session import SessionLocal, get_db
from ..models import LocationShareSession, Route
from ..schemas.location_sharing import LocationShareStartIn, LocationShareUpdateIn
from .common import commit_or_409

router = APIRouter(prefix="/location-sharing", tags=["Location sharing"])

SHARE_LIFETIME = timedelta(minutes=20)
LOCATION_RETENTION = timedelta(hours=24)
STALE_AFTER = timedelta(seconds=90)
limit_start = rate_limit("location-share-start", lambda: 8)
limit_update = rate_limit("location-share-update", lambda: 30)
limit_lookup = rate_limit("location-share-lookup", lambda: 120)
limit_stop = rate_limit("location-share-stop", lambda: 12)


def _now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _purge_expired(db: Session, now: datetime) -> None:
    db.execute(update(LocationShareSession).where(
        LocationShareSession.status == "active",
        LocationShareSession.expires_at <= now,
    ).values(status="expired", latitude=None, longitude=None, source=None, last_updated_at=None))
    db.execute(delete(LocationShareSession).where(
        LocationShareSession.status != "active",
        LocationShareSession.created_at < now - LOCATION_RETENTION,
    ))
    db.flush()


async def cleanup_expired_location_sessions() -> None:
    while True:
        await asyncio.sleep(60)
        with SessionLocal() as db:
            _purge_expired(db, _now())
            db.commit()


def _matching_statement(bus_number: str | None, route_code: str | None):
    stmt = select(LocationShareSession)
    if bus_number is not None:
        stmt = stmt.where(LocationShareSession.bus_number == " ".join(bus_number.split()).upper())
    elif route_code is not None:
        stmt = stmt.where(LocationShareSession.route_code == route_code.strip().upper())
    else:
        raise HTTPException(422, "Search by one bus number or route number.")
    return stmt


def _public_location(session: LocationShareSession) -> dict:
    return {
        "bus_number": session.bus_number,
        "route_code": session.route_code,
        "latitude": session.latitude,
        "longitude": session.longitude,
        "timestamp": session.last_updated_at.replace(tzinfo=timezone.utc).isoformat()
        if session.last_updated_at else None,
        "source": session.source,
    }


@router.post("/sessions", status_code=201, dependencies=[Depends(limit_start)])
def start_sharing(body: LocationShareStartIn, response: Response, db: Session = Depends(get_db)):
    route = db.scalar(select(Route).where(Route.code == body.route_code))
    if route is None:
        raise HTTPException(422, "Select a route from the available routes.")

    now = _now()
    _purge_expired(db, now)
    db.execute(update(LocationShareSession).where(
        LocationShareSession.bus_number == body.bus_number,
        LocationShareSession.status == "active",
    ).values(status="stopped", latitude=None, longitude=None, source=None, last_updated_at=None))

    token = secrets.token_urlsafe(32)
    session = LocationShareSession(
        id=str(uuid4()),
        token_hash=hashlib.sha256(token.encode("utf-8")).hexdigest(),
        bus_number=body.bus_number,
        route_code=body.route_code,
        status="active",
        created_at=now,
        expires_at=now + SHARE_LIFETIME,
    )
    db.add(session)
    commit_or_409(db, "A location-sharing session is already active for this bus.")
    response.headers["Cache-Control"] = "no-store"
    return {
        "session_id": session.id,
        "token": token,
        "bus_number": session.bus_number,
        "route_code": session.route_code,
        "status": session.status,
    }


def _authorized_session(
    session_id: str,
    credentials: HTTPAuthorizationCredentials | None,
    db: Session,
    allow_inactive: bool = False,
) -> LocationShareSession:
    if credentials is None:
        raise HTTPException(401, "A sharing-session token is required.")
    token_hash = hashlib.sha256(credentials.credentials.encode("utf-8")).hexdigest()
    session = db.scalar(select(LocationShareSession).where(
        LocationShareSession.id == session_id,
        LocationShareSession.token_hash == token_hash,
    ))
    if session is None:
        raise HTTPException(404, "Sharing session not found.")
    if session.status == "active" and session.expires_at <= _now():
        session.status = "expired"
        session.latitude = None
        session.longitude = None
        session.source = None
        session.last_updated_at = None
        db.commit()
    if session.status != "active" and not allow_inactive:
        raise HTTPException(409, "This location-sharing session is no longer active.")
    return session


@router.post("/sessions/{session_id}/location")
def update_location(
    session_id: str,
    body: LocationShareUpdateIn,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer),
    db: Session = Depends(get_db),
    _rate_limit: None = Depends(limit_update),
):
    session = _authorized_session(session_id, credentials, db)
    now = _now()
    session.latitude = body.latitude
    session.longitude = body.longitude
    session.source = body.source
    session.last_updated_at = body.observed_at.astimezone(timezone.utc).replace(tzinfo=None)
    session.expires_at = now + SHARE_LIFETIME
    db.commit()
    return {"status": "active", "timestamp": body.observed_at}


@router.post("/sessions/{session_id}/stop", status_code=204)
def stop_sharing(
    session_id: str,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer),
    db: Session = Depends(get_db),
    _rate_limit: None = Depends(limit_stop),
):
    session = _authorized_session(session_id, credentials, db, allow_inactive=True)
    if session.status == "active":
        session.status = "stopped"
        session.latitude = None
        session.longitude = None
        session.source = None
        session.last_updated_at = None
        db.commit()


@router.get("/latest")
def latest_location(
    bus_number: str | None = Query(default=None, min_length=1, max_length=40),
    route_code: str | None = Query(default=None, min_length=1, max_length=40),
    db: Session = Depends(get_db),
    _rate_limit: None = Depends(limit_lookup),
):
    if (bus_number is None) == (route_code is None):
        raise HTTPException(422, "Search by one bus number or route number.")
    now = _now()
    _purge_expired(db, now)
    db.commit()
    matching = _matching_statement(bus_number, route_code)
    active = db.scalar(matching.where(
        LocationShareSession.status == "active",
        LocationShareSession.last_updated_at.is_not(None),
    ).order_by(LocationShareSession.last_updated_at.desc()).limit(1))
    if active is not None:
        status = "stale" if now - active.last_updated_at > STALE_AFTER else "live"
        return {"status": status, "location": _public_location(active)}
    active_without_location = db.scalar(matching.where(
        LocationShareSession.status == "active"
    ).limit(1))
    if active_without_location is not None:
        return {"status": "no_location_available", "location": None}
    latest = db.scalar(matching.order_by(LocationShareSession.created_at.desc()).limit(1))
    if latest is not None:
        return {"status": "sharing_unavailable", "location": None}
    return {"status": "no_location_available", "location": None}
