"""FastAPI application entry point."""
from __future__ import annotations

import asyncio
import logging
from contextlib import asynccontextmanager, suppress
from pathlib import Path

from fastapi import APIRouter, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from .api import admin, ai, analytics, auth, booking, location_sharing, passenger, transport
from .config import PROJECT_DIR, settings
from .database.session import init_db

log = logging.getLogger("ksrtc")


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    if settings.secret_is_ephemeral:
        log.warning("SECRET_KEY is not set (or is a placeholder): using a temporary key. Sign-ins end when the server restarts. "
                    "Run scripts\\setup.ps1 or set SECRET_KEY in .env.")
    cleanup_task = asyncio.create_task(location_sharing.cleanup_expired_location_sessions())
    try:
        yield
    finally:
        cleanup_task.cancel()
        with suppress(asyncio.CancelledError):
            await cleanup_task


app = FastAPI(
    title="SANCHARI SEVA — KSRTC Travel Intelligence",
    description="KSRTC/public bus information API: search, journey planning, grounded AI assistant, analytics and administration. "
                "Sample records are illustrative demo data, not verified KSRTC operating information.",
    version="1.0.0", lifespan=lifespan,
    docs_url="/api/docs" if settings.enable_docs else None, redoc_url=None,
    openapi_url="/api/openapi.json" if settings.enable_docs else None)

app.add_middleware(CORSMiddleware, allow_origins=settings.cors_origins, allow_methods=["*"], allow_headers=["*"])


@app.middleware("http")
async def security_headers(request: Request, call_next):
    resp = await call_next(request)
    resp.headers.setdefault("X-Content-Type-Options", "nosniff")
    resp.headers.setdefault("X-Frame-Options", "DENY")
    resp.headers.setdefault("Referrer-Policy", "same-origin")
    return resp


@app.exception_handler(RequestValidationError)
async def validation_handler(request: Request, exc: RequestValidationError):
    msgs = []
    for e in exc.errors():
        loc = [str(x) for x in e.get("loc", []) if x not in ("body", "query", "path")]
        msg = str(e.get("msg", "Invalid value")).replace("Value error, ", "")
        msgs.append({"field": ".".join(loc) or None, "message": msg})
    return JSONResponse(status_code=422, content={"detail": "; ".join((f"{m['field']}: " if m["field"] else "") + m["message"] for m in msgs),
                                                  "errors": msgs})


api = APIRouter(prefix="/api")
for r in (auth.router, passenger.router, transport.router, booking.router, location_sharing.router,
          ai.router, analytics.router, admin.router):
    api.include_router(r)


@api.get("/health", tags=["System"])
def health():
    return {"status": "ok"}


app.include_router(api)

DIST = PROJECT_DIR / "frontend" / "dist"
if DIST.exists():  # optional single-process mode after `npm run build`
    app.mount("/assets", StaticFiles(directory=DIST / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def spa(path: str):
        if path.startswith("api/"):
            return JSONResponse(status_code=404, content={"detail": "Not found."})
        f = (DIST / path).resolve()
        if path and f.is_file() and DIST.resolve() in f.parents:
            return FileResponse(f)
        return FileResponse(DIST / "index.html")
