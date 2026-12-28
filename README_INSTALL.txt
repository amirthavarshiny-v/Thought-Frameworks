THOUGHT FRAMEWORKS — FIGMA LOCAL CORS FIX (ONE FILE)

WHY THIS PATCH IS NEEDED
Figma plugin UI is hosted in a sandboxed iframe and sends fetch requests with Origin: null.
The current backend CORS allowlist names figma.com origins, which does not match `null`.
Chrome can open /api/health directly while the plugin fetch still fails.

INSTALL
1. Close the Figma plugin panel.
2. Stop the Thought Frameworks backend terminal (Ctrl+C).
3. Extract this ZIP.
4. Copy the file under REPLACE/backend/app/main.py into your existing project at
   backend/app/main.py, choosing Replace.
5. Restart the backend using your usual command. Keep it bound to localhost/127.0.0.1;
   do not expose this development API to the public internet.
6. In Figma, run Thought Frameworks Live Sync again and click Connect to local app.

This patch changes only backend CORS handling. It does not replace routes, database
storage, prototype generation, the frontend, or the Figma plugin files. The local API
uses wildcard CORS without credentials because Figma's sandboxed iframe has a null origin.
