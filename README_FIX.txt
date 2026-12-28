THOUGHT FRAMEWORKS LIVE SYNC — MANIFEST CORRECTION

This is a one-file correction only.

1. Extract this ZIP.
2. Copy REPLACE\figma-bridge\manifest.json into your EXISTING Thought Frameworks project folder at:
   <project-root>\figma-bridge\manifest.json
3. Choose Replace when prompted.
4. Open the copied manifest in Notepad and confirm devAllowedDomains contains ONLY:
   "http://localhost:8000"
   There must be NO "127.0.0.1" entry.
5. In Figma Desktop, choose Plugins > Development > Import plugin from manifest.
6. IMPORTANT: select the manifest in your EXISTING project folder (the path in step 2), NOT the manifest inside this extracted patch folder.
7. Run Thought Frameworks Live Sync again.

The manifest points to code.js and ui.html beside it, so import from the existing project folder where all three files are present.
