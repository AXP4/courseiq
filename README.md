# CourseIQ

**AI-powered course outline parser and academic dashboard for University of Calgary students.**

CourseIQ takes a course outline PDF, sends it to the Gemini 2.5 Flash API, and extracts everything — assessments, due dates, grading weights, instructor info, grade scales, passing requirements, and late policies — then organizes it into a semester-wide calendar and an interactive grade calculator.

**Live demo → [courseiq.netlify.app](https://courseiq.netlify.app)**

---

## Features

- **PDF parsing via Gemini 2.5 Flash** — native PDF input, no manual data entry. Upload one or multiple outlines at once.
- **Semester calendar** — month-view calendar showing all assessments across courses, with lab rescheduling around Alberta statutory holidays (including Easter Monday) and term breaks.
- **Interactive grade calculator** — per-component score inputs with drop-lowest logic, points-cap mode (e.g. ENSF 380's 10/14 pt lab system), and a "what do I need?" target calculator.
- **Section picker** — for multi-section courses, the app resolves lab/tutorial day assignments after you select your section.
- **Unscheduled assessments** — items without dates (e.g. final exams, in-class quizzes by week reference) surface in a dedicated panel with contextual date hints and an inline date-entry form.
- **Instructor & TA info** — names, emails, offices, and office hours extracted per section, including co-instructor support.
- **Passing requirements & late policy** — always visible on the Info & Grades tab, even when empty.
- **PWA** — installable as a desktop or mobile app via any modern browser.
- **Fully client-side** — no backend, no account. All data stays in your browser via localStorage.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 18, Vite 5, Tailwind CSS 3 |
| AI / Parsing | Gemini 2.5 Flash (`gemini-2.5-flash`), temperature 0, native PDF input |
| Persistence | localStorage (courses, semester, API key) |
| Deployment | Netlify (auto-deploy from GitHub) |

---

## Running Locally

```bash
git clone https://github.com/AXP4/courseiq.git
cd courseiq/courseiq
npm install
npm run dev
```

Open [localhost:5173](http://localhost:5173). You will be prompted for a Gemini API key on first launch.

---

## API Key

CourseIQ requires a free Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey). The key is stored only in your browser's localStorage and is never sent to any server other than Google's.

---

## Corrections from brief

- The repo was originally named `ucalgary-academic-dashboard` and has since been renamed to `courseiq` on GitHub.
- The live demo URL (`courseiq.netlify.app`) reflects the renamed Netlify project — verify this matches your current Netlify site URL before publishing.
- Tailwind CSS is version 3 (not unversioned as implied).
