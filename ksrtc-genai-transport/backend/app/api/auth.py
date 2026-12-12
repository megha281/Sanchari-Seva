from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import settings
from ..core.ratelimit import rate_limit
from ..core.security import create_token, get_current_user, hash_password, verify_password
from ..database.session import get_db
from ..models import User
from ..schemas.auth import LoginIn, RegisterIn, TokenOut, UserOut
from .common import commit_or_409

router = APIRouter(prefix="/auth", tags=["Authentication"])
_limit = rate_limit("auth", lambda: settings.auth_rate_limit)


@router.post("/register", response_model=TokenOut, status_code=201, dependencies=[Depends(_limit)])
def register(body: RegisterIn, db: Session = Depends(get_db)):
    """Create a passenger account. Registration never grants administrator rights."""
    if not body.phone:
        raise HTTPException(422, "A valid phone number is required.")
    if db.scalar(select(User).where(User.email == body.email)):
        raise HTTPException(409, "An account with this email already exists. Sign in instead.")
    user = User(email=body.email, name=body.name, phone=body.phone, password_hash=hash_password(body.password), role="passenger")
    db.add(user)
    commit_or_409(db)
    return TokenOut(access_token=create_token(user), user=UserOut.model_validate(user))


@router.post("/login", response_model=TokenOut, dependencies=[Depends(_limit)])
def login(body: LoginIn, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.email == body.email))
    if user is None or not verify_password(body.password, user.password_hash):
        raise HTTPException(401, "Email or password is incorrect.")
    return TokenOut(access_token=create_token(user), user=UserOut.model_validate(user))


@router.post("/logout", status_code=204)
def logout(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Invalidate every token issued to this user so far."""
    user.token_version += 1
    db.add(user)
    db.commit()


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(get_current_user)):
    return user
