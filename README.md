# CourseIQ

**Turns University of Calgary course outlines into one semester calendar and a grade calculator.**

Every deadline and grade weight is buried in a different PDF. Upload your outlines, check what CourseIQ found, and get every due date in one calendar, plus a calculator that tells you what you need on the final.

**Live: [courseiq.ca](https://courseiq.ca)** (log in with an `@ucalgary.ca` email; the first visit can be slow while the free server wakes up)

![Dashboard with four courses and the October calendar](docs/screenshot.png)

## What it does

- **Reads the PDF** with Claude Haiku 5.5: grading, dates, class times, instructors, grade scale, passing requirements, late and AI policies. You review everything before it's saved.
- **Builds the calendar.** "Every Friday from week 3" becomes real dates that skip UofC holidays and the term break. Labs follow the section you pick.
- **Calculates grades**, including drop-lowest, best-X-of-Y and points-based components. Enter each mark, or just the overall % from D2L.
- **Answers "What do I need?"** for any target grade.
- **Saves to your account**, so your courses and marks are on every device. Login is a 6-digit code sent by email; there are no passwords.

<details>
<summary>Grade calculator screenshot</summary>

![Grade calculator with the two lowest quizzes dropped](docs/screenshot-grades.png)

</details>

## How it works

```mermaid
flowchart LR
  B["Website<br/>React + TypeScript<br/>GitHub Pages"] -->|HTTPS| S["Server<br/>Node + Express<br/>Azure App Service"]
  S --> D[("PostgreSQL<br/>Azure")]
  S -->|new PDFs only| C["Claude Haiku 5.5"]
  S --> E["Login emails<br/>Azure Communication Services"]
```

| Part | Built with |
|---|---|
| Website | React 18, TypeScript, Vite, Tailwind CSS |
| Server | Node 24, Express 5, TypeScript, zod |
| Database | PostgreSQL 18 |
| AI | Claude Haiku 5.5, about US$0.01 per new outline |

## Design choices

- **The AI reads, the code calculates.** Claude only reports what the outline says. Dates, dropped counts and weights are worked out in ordinary, tested code, because language models are unreliable at arithmetic.
- **Nothing from the AI is trusted.** Every answer is checked against a schema on the server, then by the student.
- **Costs are capped.** The same PDF is only paid for once, each user has daily and semester limits, and parsing stops at a monthly budget. The cost is reserved *before* each AI call, so uploads sent at the same moment can't slip past the limit.
- **Calendar dates are never stored.** They're worked out on every view, so correcting a semester date fixes everyone's calendar at once.
- **Sessions can be revoked.** Login codes and session tokens are stored only as hashes, and a session is checked on every request.

The reasoning behind each decision is in the [decision log](docs/07-decision-log.md).

## Accuracy

The parser is measured against hand-checked answer keys for 17 real outlines. On those, it gets every critical field right (weights, counts and dates). The prompt was tuned on the same outlines, so this is **not** a score for outlines it has never seen. That's why there's a review step before saving.

## Run it locally

You need Node 24, PostgreSQL and a [Claude API key](https://platform.claude.com/). On Windows, PostgreSQL is found automatically; elsewhere, set `PG_BIN` to its `bin` folder.

```bash
git clone https://github.com/AXP4/courseiq.git
cd courseiq/server
npm install
cp .env.example .env    # add ANTHROPIC_API_KEY, any long random CODE_PEPPER, and your email in ADMIN_EMAILS
npm run dev             # starts its own database on port 5433 and the API on port 3001
```

In a second terminal:

```bash
cd courseiq/courseiq
npm install
npm run dev             # http://localhost:5173
```

Without email settings, login codes are printed in the server's terminal. After logging in as the admin, add a semester under **Settings → Semester dates**.

**Tests:** run `npm test` and `npm run typecheck` in `server/` and in `courseiq/`.

## History

1. **v1:** Python and FastAPI with hand-written rules
2. **v2:** text extraction, Llama 3.3 on Groq, and regex cross-checks
3. **v3:** the whole PDF sent to Gemini from the browser, using each user's own API key; a static site on Netlify with no backend
4. **v4 (current):** full stack, with accounts, a database and one server-held AI key

Code from earlier versions is in [`archive/`](archive/README.md).

---

A student project, not affiliated with the University of Calgary. Always check dates against D2L and your official outline.
