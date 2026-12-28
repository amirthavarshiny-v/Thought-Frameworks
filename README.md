# Thought Frameworks — Integrated Local Development Package

This package brings the four supplied projects into one local application:

- **Shared frontend:** Thought Frameworks dashboard, login/signup, Test Case Agent, and Test Scenario Generator.
- **Separate authentication backend:** Express + MongoDB.
- **Separate dashboard backend:** FastAPI.
- **Separate Test Scenario backend:** FastAPI + Gemini + MongoDB + optional Jira Cloud OAuth.
- **Separate Test Case backend:** FastAPI + Gemini + MongoDB + optional TestRail.

The original feature modules and service code are retained. The frontend talks to the backends through Vite's same-origin `/api` proxy, so the browser does not need hard-coded LAN IP addresses or cross-origin API URLs.

## Requirements

- Windows 10/11 and PowerShell
- Python 3.14 (the installer also checks 3.13 and 3.12)
- Node.js LTS with npm
- MongoDB Community Server running locally on `127.0.0.1:27017`
- Internet access during first installation to download Python/npm packages
- A Gemini API key for AI generation in the Test Case and Test Scenario modules
- Optional: Tesseract OCR installed and available on PATH if you need image-based requirement extraction (PNG/JPG/TIFF/BMP) in Test Case Agent

## First-time setup

1. Extract the ZIP once. Open the folder containing `install.ps1`, `start-all.ps1`, and `package.json` in VS Code.
2. Make sure the MongoDB Windows service is running.
3. Open **Terminal → New Terminal** in VS Code (PowerShell).
4. Run:

   ```powershell
   Set-ExecutionPolicy -Scope Process Bypass
   .\install.ps1
   ```

   The installer uses the Python Launcher (`py -3.14`) rather than relying on the Windows `python` PATH alias. It creates a separate `.venv` for each Python backend, installs frontend/auth npm packages, creates missing `.env` files, and generates a local JWT secret. Existing `.env` files are not overwritten.

5. Add your Gemini key to both files:
   - `services\scenario\.env` → `GEMINI_API_KEY=...`
   - `services\testcase\.env` → `GEMINI_API_KEY=...`

   The default model is `gemini-2.5-flash`. If you use another model available to your API key, set `GEMINI_MODEL` in the corresponding `.env` file.

6. Start the complete application:

   ```powershell
   .\start-all.ps1
   ```

7. Open **http://127.0.0.1:5173**.

## Service and port map

| Service | Local URL | Port |
|---|---|---:|
| Shared frontend | http://127.0.0.1:5173 | 5173 |
| Authentication API | http://127.0.0.1:5001/api/health | 5001 |
| Dashboard API | http://127.0.0.1:8000/api/health | 8000 |
| Test Scenario API | http://127.0.0.1:8001/health | 8001 |
| Test Case API | http://127.0.0.1:8002/health | 8002 |
| MongoDB | `mongodb://127.0.0.1:27017` | 27017 |

The startup script checks every required port before launching. If a port is already occupied, it reports the process/PID and stops rather than killing an unrelated application or silently changing ports. It then starts each service in its own PowerShell window and waits for its health endpoint.

## Optional integrations

### Jira Cloud (Test Scenario)

Fill in `services\scenario\.env`:

- `JIRA_CLIENT_ID`
- `JIRA_CLIENT_SECRET`
- `JIRA_REDIRECT_URI=http://127.0.0.1:8001/api/jira/callback`
- `FRONTEND_URL=http://127.0.0.1:5173`
- `JIRA_TOKEN_ENCRYPTION_KEY`

Generate a Fernet key inside the Scenario backend environment:

```powershell
.\services\scenario\.venv\Scripts\python.exe -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
```

Register the exact redirect URI in the Atlassian developer console. Jira is optional; the rest of the app can start without Jira credentials.

### TestRail (Test Case)

Fill in `services\testcase\.env` with `TESTRAIL_URL`, `TESTRAIL_EMAIL`, and `TESTRAIL_API_KEY`. TestRail is optional.

## Useful commands

```powershell
# Recheck all local services
.\check-health.ps1

# Reinstall/update Python and npm dependencies
.\install.ps1

# Build the shared frontend for production validation
npm run build
```

To stop the application, close the PowerShell windows titled `Thought Frameworks - ...`. `stop-all.ps1` explains this safe shutdown behavior; it does not kill processes by port.

## Important notes

- The login page uses the supplied Express authentication backend and an HTTP-only JWT cookie. The dashboard is shown only after `/api/auth/me` confirms the session.
- The Test Case and Test Scenario frontends call their own backend services through `/api/testcase` and `/api/scenario` Vite proxy routes.
- The dashboard's own test-design module remains a separate dashboard feature; the Test Case Agent and AI Test Scenario Generator are separate integrated modules.
- AI generation requires a valid Gemini API key and network access. Health checks only prove the API process responds; they do not validate an external Gemini/Jira/TestRail account.
- MongoDB is shared as a local server, but the services use separate databases/collections: `thought_frameworks_auth`, `testcase_agent`, and `scenarioai_db`.
- The package intentionally does not include private `.env` files, API keys, OAuth secrets, or local virtual environments.

## AI Prototype Generator

The dashboard includes a new **AI Prototype Generator** sidebar workspace. It accepts PDF, DOCX and TXT requirement documents, creates a structured multi-screen prototype plan, previews the screens inside the dashboard, and can generate a separate visual mockup image for the selected screen.

The dashboard backend reads these optional variables from `backend/.env` (the `TF_` prefix is required):

```dotenv
TF_GEMINI_API_KEY=your_gemini_api_key
TF_GEMINI_MODEL=gemini-2.5-flash
TF_OPENAI_API_KEY=your_openai_api_key
TF_OPENAI_IMAGE_MODEL=gpt-image-1
```

- Gemini powers requirement-to-screen planning. If `TF_GEMINI_API_KEY` is not configured, the module shows a clearly labelled starter prototype instead of claiming that it analysed the requirement with AI.
- OpenAI image generation powers the **Generate image** action. It requires `TF_OPENAI_API_KEY`; without it, the backend returns a configuration message and the rest of the dashboard continues to work.
- PDF extraction requires the added `pypdf` package. Run the normal project installer after replacing the files so the dashboard backend installs the updated requirements.

### Figma bridge

The `figma-plugin` folder contains a small Figma development plugin. In Figma, import its `manifest.json` through **Plugins → Development → Import plugin from manifest**. In the dashboard, use **Export for Figma** to download the prototype JSON, then paste/open that JSON in the plugin and choose **Create editable frames**. It creates editable Figma frames, text nodes and shapes. To bring a selected Figma frame back, use **Export selected frame JSON** in the plugin and **Import JSON** in the dashboard. This first bridge transfers the frame's text structure; it is not a full-fidelity round-trip of every Figma property or component.


## BrowserStack

1. Install/keep the Scenario service dependencies from `requirements.txt`.
2. Generate a Fernet key inside the Scenario service virtual environment:

   ```powershell
   .\.venv\Scripts\python.exe -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
   ```

3. Add the generated value to `services/scenario/.env`:

   ```dotenv
   BROWSERSTACK_TOKEN_ENCRYPTION_KEY=PASTE_GENERATED_FERNET_KEY
   ```

4. Restart the Scenario API. Open BrowserStack in the Thought Frameworks sidebar and connect with the BrowserStack username and access key from Account Settings.

Credentials are validated against the BrowserStack Automate Browser API, encrypted before being stored in MongoDB, and never sent back to the frontend. The page shows supported browser combinations, links to BrowserStack Live for manual sessions, generates a Selenium 4 starter configuration, and reads recent Automate builds and session reports.

Automated tests still need to be implemented in or connected to the user's Selenium/Appium test suite. BrowserStack Automate runs that suite when the WebDriver session is created by the test runner; the integration page does not fabricate test results or claim to launch arbitrary generated test steps by itself.

Official docs: https://www.browserstack.com/docs/automate/api-reference and https://www.browserstack.com/docs/automate/api-reference/selenium/authentication
