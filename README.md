# SANCHARI SEVA

**Digital Travel Intelligence.** A full-stack KSRTC / public-bus information platform:
grounded Gemini travel assistant, advanced search, route explorer, saved routes, analytics studio and an
admin control centre with validated CSV import.

> **Data notice.** The bundled dataset (`data/demo/*.csv`) is **illustrative demonstration data**. Every record is flagged
> `is_demo`. Schedules, durations, distances and fares are *not* verified current KSRTC operating information. Stop coordinates are approximate city-level positions.
> The system has **no official KSRTC GPS feed**. Its optional live-location view shows only the latest location explicitly shared by a passenger as an approximate bus proxy; route-based arrival estimates are conditional and are not official or guaranteed. There is no seat availability, confirmed ticket booking, alerts or passenger-demand data. Passengers can submit a booking request for administrator follow-up; this does not reserve a seat or issue a ticket.

---------------------------------------------------------------------------------------------------

## 1. Quick start (Windows)

Prerequisites: **Python 3.10+** (python.org, tick *Add to PATH*) and **Node.js 18+** (nodejs.org). Internet access for installing packages.

```powershell
# in the project folder (right-click → Open in Terminal)
powershell -ExecutionPolicy Bypass -File scripts\setup.ps1     # one time
powershell -ExecutionPolicy Bypass -File scripts\start.ps1     # every time
```

`setup.ps1` checks prerequisites, creates `backend\.venv`, installs backend and frontend packages, creates `.env`
with a generated `SECRET_KEY` (**never overwrites an existing `.env`**), creates the database, loads the demo dataset
(**does nothing to an already populated database**) and offers to create the administrator.

`start.ps1` opens two windows and prints the URLs:

| What | URL |
|---|---|
| Website | http://localhost:5173 |
| API health | http://127.0.0.1:8000/api/health |
| Interactive API docs (development) | http://127.0.0.1:8000/api/docs |

### Create the administrator
There is **no default admin and no default password**; website registration only creates passengers.
```powershell
backend\.venv\Scripts\python.exe backend\scripts\create_admin.py --email you@example.com --name "Your Name"
```
You are prompted for the password (8+ characters, letters and numbers). Use `--promote` to upgrade an existing account.
For automation set `ADMIN_PASSWORD` in the environment first. Then sign in and open **Admin** in the navigation.

### Configure Gemini
1. Get a key at https://aistudio.google.com/apikey.
2. Put it in `.env`: `GEMINI_API_KEY=your-key` (optionally `GEMINI_MODEL=gemini-2.5-flash`).
3. Restart the backend. The Assistant page badge changes from *Database mode* to *Gemini enabled*.

The key stays on the server (the browser never sees it). Without a key the assistant runs in a clearly labelled **database mode**:
search still works and replies are produced directly from stored records, never presented as AI output.

### Optional: single-process mode
`cd frontend; npm run build` then start only the backend: it serves `frontend/dist` at http://127.0.0.1:8000.

### Replace the demo data with verified data
Use **Admin → Import & Validation** (CSV with preview), or `backend\.venv\Scripts\python.exe backend\scripts\seed_demo.py --csv-dir <folder> --replace`
(wipes transportation data, keeps users). Column formats: see `data/demo/*.csv` or download templates from the import page.

### Official KSRTC dataset: access and import status
Checked **2026-10-29** against the [Karnataka OGD catalogue entry](https://karnataka.data.gov.in/catalog/transport-services-offered-ksrtc). It describes KSRTC routes and route kilometres across 17 Karnataka districts and 7 neighbouring States. The catalogue lists an annual resource, **“Division wise Route and route Kms for the year 2024-2025”**, as an XLS file (`application/vnd.ms-excel`, 31,232 bytes), published and updated **08/07/2026**:

- [Resource page](https://karnataka.data.gov.in/resource/division-wise-route-and-route-kms-year-2024-2025)
- [Catalogue-listed XLS URL](https://www.data.gov.in/files/ogd20/ogdpv2dms/s3fs-public/604841939/Version_1/Route_KMs_2024_2025.xls)

The catalogue page is accessible, but the file host returned **HTTP 403** when this project was checked. Alternate file paths returned HTML rather than an Excel workbook. Therefore **the original file is not in this project** (`data/official/Route_KMs_2024_2025.xls` is missing), and its sheets, columns, rows, and actual contents could not be verified. No official records have been imported; the database and app remain on the separately labelled demo dataset.

The existing import UI and seed script accept **CSV only** in the app's six-entity schema (stops, routes, route stops, services, schedules, fares). Do not upload/convert this XLS as if it were those records. Until the workbook is available and its actual headers are inspected, no column mapping is safe. Even the catalogue's route-kilometre scope does not establish stop sequences, service schedules, fares, passenger counts, or live operations.

#### Obtain the original workbook
1. Open the resource page above and use its **XLS Download** button. If it downloads, save the original unchanged as `data\official\Route_KMs_2024_2025.xls`.
2. Verify it is the expected file (31,232 bytes according to the catalogue) and inspect its workbook sheets and headers before attempting any import. If the catalogue still denies the download, request the resource from the KSRTC catalogue contact or provide the downloaded workbook to the maintainer; do not substitute another dataset.
3. Once the workbook can be inspected, implement a source-specific importer only for fields actually present. Keep the original in `data\official\` and preserve the CSV demo files in `data\demo\`.

The Windows app commands are unchanged while official integration is blocked:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\setup.ps1
powershell -ExecutionPolicy Bypass -File scripts\start.ps1
powershell -ExecutionPolicy Bypass -File scripts\test.ps1
```

`setup.ps1` currently seeds **DEMO DATA**; it does not import the official XLS. Do not run `seed_demo.py --replace` against a database you need to preserve.

---------------------------------------------------------------------------------------------------

## 2. Features

**Passengers (no account needed):** home with journey search · autocomplete search (source, destination, date, period, depart-after, service type,
direct-only, max duration; sort by departure / duration / fare; filters, counts, clear, empty and loading states; compare up to 3 services; save) ·
Route Explorer (ordered stop timeline, schematic coordinate plot, services and schedules, alternatives) · passenger-consented **Update My Bus Location** and **Track My Bus Live** (latest-only approximate location sharing, manual fallback, short-lived sharing sessions, status and route-based estimates when data supports them) ·
Information Centre (routes, stops, services, schedules, fares with search/sort/filter/pagination) · Analytics Studio · Alerts & Safety guidance · AI Assistant · separate booking-request page with a sample 2+3 seat layout and a seven-seat rear row.
Booking requests collect passenger contact and journey details; administrators can review them under **Admin → Booking Requests**. The sample seat layout is not live inventory, and requests are not confirmed bookings.

**Accounts:** register with name, email, phone and password; login; logout (invalidates tokens server-side); profile with customer details and signed-in booking-request history; saved routes, recent searches and travel preferences.
Guests keep saved routes/recent searches/preferences in the browser's localStorage; signed-in users in the database (not merged on login).

**Admin:** dashboard with live data-quality checks · CRUD for routes (with ordered stop editor), services, stops, schedules, fares with confirmation dialogs ·
CSV import with validation, duplicate detection, row-level error report, preview, atomic commit and history · CSV/ZIP export · dataset timestamps.

**Analytics Studio:** KPIs; routes by source/destination; distance distribution; most represented routes; departures by period/hour; frequency by route; duration distribution;
service-type distribution; schedule coverage; filters; sortable paginated tables; CSV per chart/table and PNG per chart; dataset-edit history.
Metrics are computed with pandas from database records and labelled as supply, **not demand**. No time series is fabricated; with no historical data the History tab says so.

### How the AI workflow is grounded
```
message → server-side extraction (rules; Gemini JSON extraction only when rules find nothing)
        → catalog query over stored records → validated compact FACTS (≤8 options)
        → Gemini wording of FACTS (system prompt forbids invention)  → output check
        → reply (+ structured cards)
```
* Gemini never gets database access, only the FACTS for that question.
* **Output check:** every time, service number and rupee amount in Gemini's reply must appear in FACTS, otherwise the reply is discarded and the database-mode reply is used with a notice.
* Missing key, SDK, timeout, quota or error → database mode, labelled (`mode`, `fallback_reason`, `notice` in the API response).
* Session context supports follow-ups ("what stops are on this route?", "show an alternative"). Input limit 500 chars; chat rate limit per IP (default 20/min).
* Code is isolated in `backend/app/services/gemini_service.py` (Google GenAI SDK, `from google import genai`).

### Known modelling limits
* A service is assumed to stop at **all** stops of its route. Partial-route journey times scale the route's stop offsets by that timetable row's duration.
* Fares are full-route fares; partial journeys show "fare listed for full route only".
* Transfers: single transfer, same day, 15–240 min layover, from timetable data only; not guaranteed.
* The route plot is a schematic projection of coordinates, not a street map (no tiles, no external map dependency).

---------------------------------------------------------------------------------------------------

## 3. Technology and versions

| Layer | Choice |
|---|---|
| Frontend | React 18, Vite 5, TypeScript 5, React Router 6, Recharts 2, lucide-react, custom CSS design system (no Tailwind) |
| Backend | Python ≥3.10, FastAPI ≥0.115, Pydantic 2, SQLAlchemy 2.0, PyJWT, python-dotenv |
| Data | SQLite, pandas, NumPy |
| AI | `google-genai` (Google GenAI SDK), model configurable (default `gemini-2.5-flash`) |
| Tests | pytest + httpx (backend), Vitest + Testing Library (frontend) |

Passwords use stdlib **scrypt** with per-user salt. Sessions are signed JWTs (12 h) with a per-user `token_version` so logout invalidates them.
Admin endpoints are protected by a router-level `require_admin` dependency on the server; hiding UI is never the only control.

## 4. Project structure
```
backend/app/{api,models,schemas,services,analytics,database,core}/ main.py config.py
backend/scripts/   init_db.py seed_demo.py create_admin.py generate_demo_data.py
backend/tests/     pytest suite
frontend/src/{components,layouts,pages,services,hooks,charts,styles,test}
data/demo/         labelled demo CSVs        scripts/ setup.ps1 start.ps1 test.ps1
```
Core logic is deliberately framework-free so it is unit-testable: `services/journeys.py` (search/planning), `validation.py` (CSV checks),
`analytics/engine.py`, `assistant.py`.

## 5. Database schema (SQLite via SQLAlchemy; created by `init_db`)
| Table | Key columns / constraints |
|---|---|
| `users` | email (unique), name, password_hash, role (`passenger`/`admin`), token_version, preferences_json |
| `stops` | name (unique), code, latitude, longitude, district, is_demo |
| `routes` | code (unique), source_stop_id → stops, destination_stop_id → stops (RESTRICT), distance_km, is_demo |
| `route_stops` | route_id (CASCADE), stop_id, sequence, distance_from_start_km, offset_minutes; unique (route, sequence) and (route, stop) |
| `services` | service_no (unique), name, route_id (CASCADE), service_type (indexed), is_active, is_demo |
| `schedules` | service_id (CASCADE), departure_time `HH:MM`, arrival_time `HH:MM` (earlier ⇒ next day), operating_days; unique (service, departure) |
| `fares` | service_id (unique, CASCADE), amount_inr (full route), is_demo |
| `saved_routes` | user_id (CASCADE), source, destination, service_no, label; unique per user/journey |
| `recent_searches` | user_id (CASCADE), source, destination, travel_date, period, created_at (last 20 kept) |
| `dataset_imports` | entity, filename, status (`committed`/`rejected`), row counts, errors_json, created_by |
| `dataset_meta` | key/value: dataset_name, source, updated_at |
| `booking_requests` | passenger contact and journey details, passenger_count, selected_seats_json, status, created_at; admin-only listing |

Foreign keys are enforced (`PRAGMA foreign_keys=ON`).

## 6. REST API (full interactive docs at `/api/docs`)
* **Auth:** `POST /api/auth/register|login|logout`, `GET /api/auth/me`
* **Transport (public):** `GET /api/meta, /stops, /stops/suggest, /routes, /routes/{id}, /services, /service-types, /schedules, /fares, /search, /plan`
* **Location sharing (public lookup; capability-token protected updates):** `POST /api/location-sharing/sessions`, `POST /api/location-sharing/sessions/{id}/location`, `POST /api/location-sharing/sessions/{id}/stop`, `GET /api/location-sharing/latest?bus_number=...` or `?route_code=...`. Only the latest point is retained; stopped-session coordinates are cleared, inactive sessions expire after 20 minutes without updates, and inactive records are purged after 24 hours.
* **AI:** `POST /api/ai/chat`, `GET /api/ai/suggestions`
* **Passenger (auth):** `GET/POST/DELETE /api/me/saved-routes`, `GET/POST/DELETE /api/me/recent-searches`, `GET/PUT /api/me/preferences`
* **Analytics:** `GET /api/analytics/overview|routes|schedules|history`, `/export/{report}` (public, aggregate); `/analytics/quality` (admin)
* **Admin (admin only):** CRUD `/api/admin/{stops,routes,services,schedules,fares}`, `POST /import/preview|commit`, `GET /imports`, `/imports/{id}`, `/export/{entity}`, `/export-all`, `/template/{entity}`, `/quality`, `/overview`

Errors use `{"detail": "..."}` with 401/403/404/409/422/429 as appropriate.

## 7. CSV import rules
Order: stops → routes → route_stops → services → schedules → fares. Checks: required columns/fields, duplicates in file, unknown stop/route/service references,
negative or non-numeric distances, coordinate ranges, invalid `HH:MM` times, equal departure/arrival, invalid operating days, fares ≤ 0, stop-sequence gaps,
first/last stop ≠ route source/destination, decreasing distance/offset. **Any invalid row rejects the whole file**; nothing is written until commit (single transaction). Rows whose key exists are updated.
`route_stops` replaces the full stop list of each route in the file.

## 8. Testing
```powershell
powershell -ExecutionPolicy Bypass -File scripts\test.ps1     # pytest + vitest + vite build
```
Backend (`backend/tests`): database init and seeding, foreign keys, route search/filters/sorting/invalid queries, planner transfers, auth/hashing/privacy,
admin authorization for every admin endpoint, admin CRUD reflected in search and analytics, CSV validation/import/rejection/export round-trip,
analytics calculations, missing Gemini key, Gemini failure fallback, hallucination rejection, rate limiting.
Frontend (`frontend/src/test`): autocomplete keyboard selection, form validation/swap, error normalisation, formatters.

### What was and was not verified when this package was built
The build sandbox had **no network access**, so FastAPI, SQLAlchemy, pytest, npm packages and the Gemini API could not be installed or called. Honest status:

| Item | Status |
|---|---|
| Python syntax compile of every backend file | ✅ done |
| Framework-free logic tests (journey search and connections, CSV validation, analytics, assistant incl. fake-Gemini success/failure/hallucination) | ✅ **23 executed, all passed** (pandas + stdlib only) |
| Demo CSVs pass the validator in dependency order | ✅ |
| Syntax parse of all 35 frontend TS/TSX files | ✅ no errors |
| Backend API/database pytest suite (needs fastapi, sqlalchemy, httpx) | ⚠️ **written, NOT executed** |
| Frontend `vitest`, `tsc --noEmit`, `vite build` | ⚠️ **NOT executed** |
| Real Gemini call | ⚠️ **NOT tested** (code follows the google-genai API; verify with your key) |
| `setup.ps1` / `start.ps1` on Windows | ⚠️ **NOT executed** |

Please run `scripts\test.ps1` after setup; if anything fails, the error text pinpoints it. Expect small fixes to be possible, since the API layer and UI were never run.

## 9. Future scope (not implemented, not simulated)
Official KSRTC vehicle GPS integration and verified live ETA · confirmed ticket booking and payment integration · live seat availability · real-time service alerts · voice assistant · Kannada language support · mobile app · push notifications.

## 10. Troubleshooting
* *“Cannot reach the server”* — backend window closed or port 8000 busy; restart `start.ps1`.
* *Signed out after restart* — `SECRET_KEY` missing in `.env`; run setup or set it.
* *Port 5173 busy* — Vite picks another port; add it to `CORS_ORIGINS`.
* *Assistant says database mode* — no/invalid `GEMINI_API_KEY`, or Gemini unreachable (see the notice under the reply).
* Reset demo data: `backend\.venv\Scripts\python.exe backend\scripts\seed_demo.py --replace`.
