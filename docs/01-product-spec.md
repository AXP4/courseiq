# 01: Product Spec (CourseIQ v4)

> Draft, 2026-12-17. Review and correct anything wrong.

## Problem

A UofC student taking 4–6 courses has every deadline, grade weight and passing rule buried in a different PDF course outline. CourseIQ reads the outlines and builds one semester calendar plus a grade calculator per course.

## Who it's for

- UofC students and staff with a `@ucalgary.ca` email.
- It is a small project: scaling to many users is **not** a goal.

## What changes from v3 → v4

| Area | v3 (today) | v4 (planned) |
|---|---|---|
| AI | Gemini 2.5 Flash, called from the browser | **Claude Haiku 5.5** (`claude-haiku-5-5`), called from **our server** |
| API key | Each user pastes their own Gemini key | **One owner key**, stored only on the server |
| Login | None | **Emailed 6-digit code** to a `@ucalgary.ca` address (no passwords) |
| Data storage | Browser `localStorage` (one device) | **Postgres** on Azure (follows the account) |
| Semester dates | Each student enters/edits them | **Admin sets them once per semester**; students pick a semester |
| Grade calculator scores | React memory only, lost on page change | **Saved** with the course |
| Duplicate outlines | Each upload is parsed again | **Shared parse cache** by exact file hash |
| Cost protection | N/A (user's own key) | Per-user quotas, upload limits, monthly spend cap |
| Hosting | Netlify (static) | Frontend: **Azure Static Web Apps (free)** at `courseiq.ca`; backend + DB: **Azure free tier, running non-stop** until ~Dec 2027 |
| Course data format | v3 app schema | **Test-runner (GT) schema** everywhere (screens rewritten) |

## Features (v4 scope)

### Must have
1. **Passwordless login**: enter a `@ucalgary.ca` email, receive a 6-digit code, enter it. Only `ucalgary.ca` addresses are accepted.
2. **Upload outline PDFs** → server parses with Claude → **review/edit screen** → save to account.
3. **Shared parse cache:** an identical file (byte-for-byte) is parsed once and reused for everyone. Any difference, even one byte, is a cache miss (outlines change year to year).
4. **Semester calendar** with computed due dates (existing `calendarUtils.js` logic, unchanged).
5. **Grade calculator** with drop-lowest (existing `gradeCalculator.js`), **with scores saved**.
   - **New: "overall grade" mode per component.** Instead of typing 8 lab marks, the student can type one overall % for the component (e.g. the "Labs: 92%" that D2L shows). Each component has a toggle: **Individual items** ↔ **Overall %**. In overall mode, drop-lowest is skipped (D2L's number already reflects it), and the component counts at its full weight, the same way a partly filled component counts today.
6. **Admin-set semesters:** the admin (owner) enters first/last day of classes, exam period and term break once per semester; students select from that list.
7. **Protection:** per-user parse quotas, PDF-only + size + page limits, global monthly Claude spend cap.
8. **Weight-sum warning** on the review screen when components don't add up to 100% (a gap found in v3).
9. **Runs non-stop on Azure's free tier** until about Dec 2027 (Postgres B1MS 750 h/month for 12 months + App Service F1). One-command Bicep rebuild is a nice-to-have.
10. **Frontend handles "backend offline"** gracefully (shows a message instead of breaking), e.g. while F1 wakes up or if the backend is down.

### Nice to have (only if time allows)
- Run the whole stack locally with Docker.
- 2-minute demo video linked in the README.
- Usage page: "You have N parses left today."

### Out of scope (explicitly not doing)
- Serving many users / scaling (no job queue, no autoscaling).
- Importing old v3 `localStorage` data (decision: start fresh).
- Demo/guest login.
- Passwords (the emailed code proves inbox ownership; nothing to leak).
- Sign in with Microsoft (blocked by UofC IT policy; see D38).
- Mobile app.
- Payments.

## Success criteria
- The live site is up whenever the owner needs it (open it a few minutes early, since F1 sleeps when idle).
- Owner can log in, upload a real outline, see it on the calendar, and use the grade calculator, live.
- Claude parsing matches the 12 hand-verified ground truths at the agreed bar (see [06-build-plan.md](06-build-plan.md), Phase 5).
- Monthly spend stays under $5. Azure should be ~$0 (free tier); Claude is ~1 cent per parse.
