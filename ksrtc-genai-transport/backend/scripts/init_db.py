"""Create database tables (safe to run repeatedly; never deletes data)."""
import _bootstrap  # noqa: F401
from app.config import settings
from app.database.session import init_db

init_db()
print(f"Database ready: {settings.database_url}")
