# Test Scenario Generator backend

This FastAPI service powers the Test Scenario Generator component embedded in the shared Thought Frameworks frontend. It runs independently on port `8001` and is reached through the frontend's `/api/scenario` proxy.

- Health: `GET /health`
- Generate from PDF/DOCX/TXT: `POST /api/scenarios/generate`
- Generate from extracted text: `POST /api/scenarios/generate-from-text`
- Export: `/api/scenarios/export/*`
- Saved projects: `/api/projects/*`
- Jira Cloud OAuth and issue push: `/api/jira/*`

Configure `GEMINI_API_KEY` in this folder's `.env`. MongoDB defaults to `mongodb://127.0.0.1:27017/` and database `scenarioai_db`. Jira is optional; its callback URI must be registered exactly as `http://127.0.0.1:8001/api/jira/callback`.
