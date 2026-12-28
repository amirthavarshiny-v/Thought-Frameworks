THOUGHT FRAMEWORKS — MISSING FIGMA PLUGIN FILES

Your manifest now points to code.js and ui.html, but Figma cannot find code.js beside manifest.json.

1. Extract this ZIP.
2. Open ADD\figma-bridge.
3. Copy BOTH code.js and ui.html.
4. Paste them into your actual project folder:
   <project-root>\figma-bridge\
5. The folder must contain all three files at the SAME level:
   manifest.json
   code.js
   ui.html
6. Do not paste the whole ADD folder inside your existing figma-bridge folder. Copy the two files themselves.
7. In Figma Desktop, import the manifest again from your actual project folder:
   <project-root>\figma-bridge\manifest.json

Do not change manifest.json again. This ZIP does not include a manifest replacement.
