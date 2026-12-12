"""Load a CSV dataset into the database. Defaults to the labelled DEMO dataset in data/demo.

  python scripts/seed_demo.py                    # load demo data into an empty database
  python scripts/seed_demo.py --replace          # wipe transportation data (keeps users), then load
  python scripts/seed_demo.py --csv-dir PATH     # load your own verified CSV files instead

Expected files in the folder: stops.csv, routes.csv, route_stops.csv, services.csv, schedules.csv, fares.csv (optional).
"""
import argparse
from pathlib import Path

import _bootstrap  # noqa: F401
from sqlalchemy import delete, func, select

from app.config import settings
from app.database.session import SessionLocal, init_db
from app.models import Fare, Route, RouteStop, Schedule, Service, Stop
from app.services.catalog import set_meta, touch_dataset
from app.services.importer import load_directory

ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
ap.add_argument("--csv-dir", type=Path, default=settings.demo_dir)
ap.add_argument("--replace", action="store_true", help="delete existing transportation data first (users are kept)")
args = ap.parse_args()

init_db()
with SessionLocal() as db:
    existing = db.scalar(select(func.count()).select_from(Stop)) or 0
    if existing and not args.replace:
        print(f"The database already contains {existing} stops. Nothing was changed.\n"
              "Re-run with --replace to delete the current transportation data and load this dataset instead.")
        raise SystemExit(0)
    if args.replace:
        for model in (Fare, Schedule, Service, RouteStop, Route, Stop):
            db.execute(delete(model))
        db.commit()
    try:
        results = load_directory(db, args.csv_dir)
    except ValueError as exc:
        db.rollback()
        raise SystemExit(f"Import stopped: {exc}")
    demo = args.csv_dir.resolve() == settings.demo_dir.resolve()
    set_meta(db, "dataset_name", "Illustrative demo dataset" if demo else f"Dataset from {args.csv_dir.name}")
    touch_dataset(db, "Illustrative demo records. Not verified KSRTC operating information." if demo else f"Imported from CSV folder {args.csv_dir}")
    db.commit()
for entity, out in results.items():
    print(f"  {entity:<12} created={out['created']:<4} updated={out['updated']}")
print("Dataset loaded.")
