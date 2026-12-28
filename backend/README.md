# Thought Frameworks API

FastAPI backend for the Thought Frameworks control center and the Test Design & Review module.

| Concern | Library |
|---|---|
| Language | Python 3.13 |
| REST API | FastAPI |
| ASGI server | Uvicorn |
| Request / response validation (incl. generated scenarios) | Pydantic |
| Configuration from env / `.env` | Pydantic Settings |
| Audio + JSON file uploads | python-multipart |
| Concurrent generation, non-blocking I/O | Asyncio |
| Coordinated access to the data files | Filelock |

There is no database. Each collection is a JSON file in `TF_DATA_DIR`. Every request runs as a
transaction: take an asyncio lock and a file lock per collection (always in sorted order, so no
deadlocks), load, apply the change, and write back only what changed via temp file + `os.replace`.
Failed requests write nothing. Several Uvicorn workers can share one data directory safely.

## Run it

Windows PowerShell (macOS/Linux: `source .venv/bin/activate`):

```powershell
cd backend
py -3.13 -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env        # optional
uvicorn app.main:app --reload --port 8000
```

Then, in the project root, `npm install` and `npm run dev`. Vite proxies `/api` to port 8000.
Interactive API docs: http://127.0.0.1:8000/docs

On first start the data directory is created and filled with demo data (set `TF_SEED_DEMO_DATA=false`
for empty collections). Existing files are never overwritten. Delete `backend/data` to reset.

Tests: `pip install -r requirements-dev.txt && pytest`

## Endpoints (all under `/api`)

**Dashboard** — `GET /dashboard` · `GET /projects` · `POST /projects` · `POST /projects/{id}/activate` ·
`POST /admin-actions/{id}/resolve` · `GET /integrations` · `POST /integrations/{id}/reconnect` · `GET /activity`

**Security** — `GET /security/overview` · `/security/login-activity` · `/security/audit-logs` · `/security/alerts`
(every change made through the API is recorded in the audit log)

**Voice** — `POST /transcribe` (multipart field `audio`) · `GET /voice-notes`

**Test design** (`/test-design`)

| | |
|---|---|
| `GET /summary`, `GET /requirements` | headline numbers; requirements with acceptance criteria |
| `GET /scenarios[?status=&requirementId=]`, `POST /scenarios`, `GET/PATCH/DELETE /scenarios/{id}` | list, create, open (with its test cases), rename, remove (cascades to its test cases) |
| `POST /generate` | scenarios for approved requirements' uncovered acceptance criteria |
| `POST /scenarios/{id}/approve`, `POST /scenarios/merge` | approve; merge scenarios of one requirement |
| `POST /scenarios/{id}/test-cases/generate` | `{count 1-3, replace}` — adds missing positive / negative / boundary cases |
| `GET /test-cases[?scenarioId=]`, `GET/PATCH/DELETE /test-cases/{id}`, `POST /test-cases/{id}/approve` | |
| `GET /test-cases/export?format=csv\|json` | CSV is UTF-8 with BOM (Excel) and neutralises `=`/`+`/`-`/`@` cells |
| `GET /export`, `POST /import?mode=merge\|replace` | JSON bundle round-trip; imported items get fresh IDs |

Rules enforced server-side: only *approved* requirements generate scenarios; generation never duplicates
a criterion that already has a scenario (also under concurrent requests); editing an approved scenario or
test case sends it back for review; a project needs status "Ready to Activate" and an owner to be activated;
write endpoints are idempotent where retrying is natural (activate, resolve, reconnect, approve).

## Settings (`TF_` prefix)

`DATA_DIR`, `CORS_ORIGINS` (JSON list; only needed if the frontend is served from another origin),
`MAX_UPLOAD_MB`, `LOCK_TIMEOUT_SECONDS`, `SEED_DEMO_DATA`, `GENERATION_CONCURRENCY`, `ACTOR_NAME`.

## Known limits

- **No authentication yet.** All changes are attributed to `TF_ACTOR_NAME` ("Organization Admin").
  Add auth before exposing this beyond a trusted network.
- **Generation is template-based, not an LLM.** `services/generator.py` defines a `Generator` protocol;
  implement it, validate model output with `GeneratedScenario` / `GeneratedTestCase`, and return it from `get_generator`.
- **Voice notes are stored, not transcribed.** `Transcriber` in `services/voice.py` is the hook for a speech-to-text provider.
- JSON files suit a single server and modest write volume; use a database for multi-machine deployments.
- Users & Roles, Organization Structure, Governance and the Users/Systems headline stats are static snapshot data;
  they have no editing endpoints yet. Login events are seed data until an auth system writes them.
