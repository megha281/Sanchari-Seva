import json

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from ..core.security import get_current_user
from ..database.session import get_db
from ..models import BookingRequest, RecentSearch, SavedRoute, User
from ..schemas.passenger import PreferencesIn, RecentSearchIn, SavedRouteIn
from .common import commit_or_409

router = APIRouter(prefix="/me", tags=["Passenger"])
MAX_RECENT = 20


def _saved(x):
    return {"id": x.id, "source": x.source, "destination": x.destination, "service_no": x.service_no, "label": x.label, "created_at": x.created_at}


def _recent(x):
    return {"id": x.id, "source": x.source, "destination": x.destination, "travel_date": x.travel_date, "period": x.period, "created_at": x.created_at}

def _booking_request(x):
    return {
        "id": x.id,
        "source": x.source,
        "destination": x.destination,
        "travel_date": x.travel_date,
        "passenger_count": x.passenger_count,
        "selected_seats": json.loads(x.selected_seats_json or "[]"),
        "status": x.status,
        "created_at": x.created_at,
    }


@router.get("/saved-routes")
def list_saved(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.scalars(select(SavedRoute).where(SavedRoute.user_id == user.id).order_by(SavedRoute.created_at.desc())).all()
    return {"items": [_saved(r) for r in rows]}

@router.get("/booking-requests")
def list_booking_requests(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.scalars(
        select(BookingRequest)
        .where(BookingRequest.user_id == user.id)
        .order_by(BookingRequest.created_at.desc(), BookingRequest.id.desc())
    ).all()
    return {"items": [_booking_request(row) for row in rows]}


@router.post("/saved-routes", status_code=201)
def add_saved(body: SavedRouteIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    existing = db.scalar(select(SavedRoute).where(SavedRoute.user_id == user.id, SavedRoute.source == body.source,
                                                  SavedRoute.destination == body.destination, SavedRoute.service_no == body.service_no))
    if existing:
        return _saved(existing)
    row = SavedRoute(user_id=user.id, **body.model_dump())
    db.add(row)
    commit_or_409(db)
    return _saved(row)


@router.delete("/saved-routes/{saved_id}", status_code=204)
def remove_saved(saved_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = db.get(SavedRoute, saved_id)
    if row is None or row.user_id != user.id:  # other users' rows look like they do not exist
        raise HTTPException(404, "Saved route not found.")
    db.delete(row)
    db.commit()


@router.get("/recent-searches")
def list_recent(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.scalars(select(RecentSearch).where(RecentSearch.user_id == user.id).order_by(RecentSearch.created_at.desc(), RecentSearch.id.desc()).limit(MAX_RECENT)).all()
    return {"items": [_recent(r) for r in rows]}


@router.post("/recent-searches", status_code=201)
def add_recent(body: RecentSearchIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    db.execute(delete(RecentSearch).where(RecentSearch.user_id == user.id, RecentSearch.source == body.source,
                                          RecentSearch.destination == body.destination, RecentSearch.travel_date == body.travel_date,
                                          RecentSearch.period == body.period))
    row = RecentSearch(user_id=user.id, **body.model_dump())
    db.add(row)
    db.flush()
    old = db.scalars(select(RecentSearch.id).where(RecentSearch.user_id == user.id).order_by(RecentSearch.created_at.desc(), RecentSearch.id.desc()).offset(MAX_RECENT)).all()
    if old:
        db.execute(delete(RecentSearch).where(RecentSearch.id.in_(old)))
    db.commit()
    return _recent(row)


@router.delete("/recent-searches", status_code=204)
def clear_recent(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    db.execute(delete(RecentSearch).where(RecentSearch.user_id == user.id))
    db.commit()


@router.get("/preferences")
def get_preferences(user: User = Depends(get_current_user)):
    try:
        data = json.loads(user.preferences_json or "{}")
    except ValueError:
        data = {}
    return PreferencesIn(**data).model_dump()


@router.put("/preferences")
def put_preferences(body: PreferencesIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    user.preferences_json = json.dumps(body.model_dump())
    db.add(user)
    db.commit()
    return body.model_dump()
