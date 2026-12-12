"""Create the first administrator (or promote an existing account).

Interactive:      python scripts/create_admin.py --email you@example.com --name "Your Name"
Non-interactive:  set ADMIN_PASSWORD in the environment first (useful for automation).
No default administrator exists, and registration through the website never creates one.
"""
import argparse
import getpass
import os

import _bootstrap  # noqa: F401
from pydantic import ValidationError
from sqlalchemy import select

from app.core.security import hash_password
from app.database.session import SessionLocal, init_db
from app.models import User
from app.schemas.auth import AdminRegisterIn as RegisterIn

ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
ap.add_argument("--email", required=True)
ap.add_argument("--name", default="Administrator")
ap.add_argument("--promote", action="store_true", help="make an existing account an administrator (password unchanged)")
args = ap.parse_args()

init_db()
with SessionLocal() as db:
    user = db.scalar(select(User).where(User.email == args.email.strip().lower()))
    if user and args.promote:
        user.role = "admin"
        db.commit()
        print(f"{user.email} is now an administrator.")
        raise SystemExit(0)
    if user:
        raise SystemExit("An account with this email already exists. Use --promote to make it an administrator.")
    pw = os.environ.get("ADMIN_PASSWORD") or getpass.getpass("Password (8+ characters, letters and numbers): ")
    if not os.environ.get("ADMIN_PASSWORD") and getpass.getpass("Repeat password: ") != pw:
        raise SystemExit("Passwords do not match.")
    try:
        data = RegisterIn(email=args.email, name=args.name, password=pw)
    except ValidationError as exc:
        raise SystemExit("Invalid input: " + "; ".join(e["msg"].replace("Value error, ", "") for e in exc.errors()))
    db.add(User(email=data.email, name=data.name, password_hash=hash_password(data.password), role="admin"))
    db.commit()
    print(f"Administrator {data.email} created. Sign in on the website, then open the Admin menu.")
