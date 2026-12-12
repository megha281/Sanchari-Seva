from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..core.security import get_optional_user
from ..core.ratelimit import rate_limit
from ..database.session import get_db
from ..models import BookingRequest, User
from ..schemas.booking import BookingRequestIn
from .common import commit_or_409

router = APIRouter(prefix="/booking-requests", tags=["Booking requests"])
_limit = rate_limit("booking-request", lambda: 5)


@router.post("", status_code=201, dependencies=[Depends(_limit)])
def create_booking_request(
    body: BookingRequestIn,
    db: Session = Depends(get_db),
    user: User | None = Depends(get_optional_user),
):
    """Save a passenger request for follow-up; this does not reserve a seat or issue a ticket."""
    row = BookingRequest(user_id=user.id if user else None, **body.to_record())
    db.add(row)
    commit_or_409(db)
    return {"request_id": row.id, "status": row.status, "selected_seats": body.selected_seats}
