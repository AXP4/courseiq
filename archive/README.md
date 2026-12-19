# Archive

Old CourseIQ code, kept to show how the design evolved. **Nothing here is used by the app.**

| Folder | Version | What it was | Why it was retired |
|---|---|---|---|
| `v1-python/` | v1 (Feb 2026) | Python/FastAPI, rule-based PDF parsing (regex + table extraction) | Outline formats vary too much for hand-written rules |
| `v2-groq/` | v2 | `pdfExtract.js` pulled raw text from the PDF (pdfjs-dist); `groq.js` sent it to Groq (Llama 3.3 70B). A regex pre-extractor cross-checked the result (~60% accurate). | Replaced in v3 by one Gemini call that reads the PDF directly. `groq.js` had become a shim re-exporting from `gemini.js`. |
| `v3-gemini/` | v3 | `gemini.js`: the prompt and the call to Gemini 2.5 Flash from the browser, with the student's own API key. | Replaced in v4 by Claude Haiku on the server (`server/src/parse/`). |

The v2 pre-extractor and merge logic still live inside `courseiq/test/runner.mjs`, which gets ported to Claude in v4 Phase 5.
