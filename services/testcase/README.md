# Test Case Agent backend

This FastAPI service powers the Test Case Agent component embedded in the shared Thought Frameworks frontend. It runs independently on port `8002` and is reached through the frontend's `/api/testcase` proxy.

- Health: `GET /health`
- Generate manually: `POST /generate-test-cases`
- Generate from a document: `POST /generate-test-cases-from-file`
- History: `GET /test-cases`
- TestRail routes: `/testrail/*`

Configure `GEMINI_API_KEY` in this folder's `.env`. MongoDB defaults to `mongodb://127.0.0.1:27017/` and database `testcase_agent`. TestRail is optional.

Run through the root scripts: `..\..\install.ps1` and `..\..\start-all.ps1` from the project root.
