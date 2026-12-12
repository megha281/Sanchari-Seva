from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
from sqlalchemy.orm import Session

from ..analytics import engine as E
from ..analytics.loader import load_data
from ..core.security import require_admin
from ..database.session import get_db
from ..services.quality import dataset_quality

router = APIRouter(prefix="/analytics", tags=["Analytics"])


class Filters:
    def __init__(self, service_type: str | None = Query(None), source: str | None = Query(None),
                 destination: str | None = Query(None), period: str | None = Query(None, pattern="^(morning|afternoon|evening|night)$")):
        self.kw = dict(service_type=service_type, source=source, destination=destination, period=period)


def _data(db, f):
    return E.apply_filters(load_data(db), **f.kw)


@router.get("/overview")
def overview(f: Filters = Depends(), db: Session = Depends(get_db)):
    return E.overview(_data(db, f))


@router.get("/routes")
def routes(f: Filters = Depends(), db: Session = Depends(get_db)):
    return E.routes_report(_data(db, f))


@router.get("/schedules")
def schedules(f: Filters = Depends(), db: Session = Depends(get_db)):
    return E.schedules_report(_data(db, f))


@router.get("/history")
def history(db: Session = Depends(get_db)):
    return E.history_report(load_data(db))


@router.get("/export/{name}")
def export(name: str, f: Filters = Depends(), db: Session = Depends(get_db)):
    try:
        text = E.export_csv(name, _data(db, f))
    except KeyError:
        raise HTTPException(404, f"Unknown report '{name}'. Available: {', '.join(E.EXPORTS)}.")
    return Response(text, media_type="text/csv", headers={"Content-Disposition": f'attachment; filename="{name}.csv"'})


@router.get("/quality", dependencies=[Depends(require_admin)])
def quality(db: Session = Depends(get_db)):
    return dataset_quality(db)
