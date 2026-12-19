# 08: Open Questions ❓

> **Start the next session here.** Each question has a recommendation; reply "agree" or give your own answer.

## Answered (2026-12-17)
| # | Question | Answer |
|---|---|---|
| Q1 | Backend language | **Node.js** |
| Q2 | JavaScript or TypeScript | **TypeScript** |
| Q3 | Is Postgres free on Azure for Students? | **Yes**: Flexible Server B1MS, 750 h/month for 12 months, 32 GB |
| Q4 | Frontend hosting | ~~Netlify~~ → **Azure Static Web Apps (Free)** (changed 2026-12-17) |
| Q5 | Output schema | **Test-runner (GT) schema** (React screens get rewritten) |
| Q6 | Demo data / DB wiped on teardown | Moot: **runs non-stop**, so data persists. Any future teardown backs up to the laptop first. |
| Q7 | Accuracy bar | **12/12 on critical fields** (weights, counts, dates, date_source); warnings OK on non-critical fields; plus an honest score on 2–3 hold-out outlines |
| Q8 | Custom domain | **Yes, buy one** (~$10–20/year, not covered by the Azure credit). Put it on the **frontend (Static Web Apps)** only; the API keeps its `*.azurewebsites.net` address, because App Service **F1 can't use custom domains**. Not urgent: buy it before Phase 6. |
| Q9 | Limits | **Agreed**: 10 parses/day, 25/semester, $3/month Claude cap, ≤ 5 MB, ≤ 30 pages |
| Q11 | Frontend TypeScript | **Yes**: convert during the GT-schema rewrite (Phase 4) |

## Still open
| # | Question | Recommendation | Blocks |
|---|---|---|---|
| Q14 ✅ | Fix these answer key errors found in the PDFs? COMS 363: remove "AI Debate" (it belongs to GRST 205; key totals 125%) and set quiz times to 18:00. ENDG 319: midterm is explicit, Nov 7, 19:00-20:30. ENSF 380: it does have an AI policy. ENGG 481: the final reflection has a date but no time. | Yes, all of them | Phase 5 scoring (answered yes 2026-12-18, applied) |
| Q15 ✅ | `modality: online` when the outline never says so (16 mismatches) | Not scored unless the outline states it | Phase 5 scoring (answered yes 2026-12-18, applied) |
| Q16 ✅ | MATH 271 / ENDG 319 "quiz in the week of X": `unknown` or `computed_from_pattern`? (CLAUDE.md contradicts itself) | `unknown` + `date_hint` | Phase 5 scoring (answered yes 2026-12-18, applied) |
| Q17 ✅ (applied 2026-12-18; "must pass" became its own condition, D47) | More likely answer key errors: ENEL 353 labs "weeks of Sep 15 and 22" (same as Q16) → `unknown`; ENSF 381 final exam "must pass" → `min_percent`, not `submit_all`; ENDG 319 Mousavi and ENGG 481 Witharanage emails differ from the PDF; ENGG 481 instructor is listed as "ALL" → lectures `["ALL"]`; PHYS 365 has an explicit AI ban the key doesn't quote | Yes, all of them | Phase 5 scoring |

Q12 answered: **`courseiq.ca` bought at Wix on 2026-12-17** (domain only, no site plan). Q10 answered: old code moved to `archive/` (v1-python, v2-groq), not deleted.

## Phase 1 findings
- **2026-12-17, spike A:** App registrations in the UofC directory → **"You don't have access" (401)**. Students can't register apps in the UofC tenant. The Microsoft Entra ID overview is also blocked (401), so the owner can't create their own tenant. **Decision (D38): emailed one-time code to `@ucalgary.ca`**, like Prep101.
- **2026-12-17, spike A (email) ✅:** ACS "Try Email" from the free `DoNotReply@…azurecomm.net` address → **UofC Outlook: Inbox** ✅; Gmail: Junk. UofC is the only audience, so the free domain is enough for now. Optional later: verify `courseiq.ca` as a sending domain (SPF/DKIM/DMARC in Wix DNS) for better reputation everywhere.
- **2026-12-18, spike B (Haiku on ENSF 338, 2 runs, `server/spikes/parse-one.mjs`):**
  - **Cost:** US$0.0060 first run, US$0.0054 with the prompt cached (~25 s each, ~7,100-7,400 output tokens). Caching works (3,490 tokens read).
  - **Correct in both runs:** all component weights and counts, all 8 lab open/close dates. The lab dates were removed from the prompt first, so this isn't a leaked answer.
  - **Inconsistent or wrong:** instructor lab sections (`[]`, then `["ALL"]`; expected `["B01"]`), Final Project open date (missed in run 2), late policy (partial in run 2).
  - **Strict structured outputs rejected our schema** (47 nullable fields vs a limit of 16; then "compiled grammar is too large"). See D41.
  - **Scorer bug fixed:** `nameSim` ignored numbers, so every "Lab Assignment N" was compared with Lab 1.
  - **Ground truth needs an owner decision (Q13).**
- **Q13 answered 2026-12-18 and applied:** grade scale scored on minimums only (letter = highest grade whose minimum is reached); exam end times stored; when only a length is given, Claude extracts `duration_minutes` and code computes the end time; ENSF 338 TA email and project modality fixed in the key.
- **2026-12-18, all 12 on Haiku** (`server/spikes/parse.mjs`, prompt in `server/spikes/prompt.mjs` with every copied test answer replaced): **US$0.068 total**, 14-38 s each. 68 mismatches, 2 perfect (ENEL 353, ENCM 369). Not a fair score yet: at least 9 are answer key errors (Q14) and 16 are unstated modality (Q15).
  - **Strong:** component weights add up to 100% in all 12; ENSF 338 lab dates all correct.
  - **Real misses:** instructor-to-section mapping (GRST 205, ENGG 481, ENSF 338, ENSF 381); ENSF 300 quiz close dates; ENSF 338 project start date and late policy; PHYS 365 weekly lab pattern; COMS 363 analytical assignment split in two; `in_class` flag on ENSF 338 labs.
- **2026-12-18, runs 2-5 of all 12 (Haiku, medium effort), US$0.07 each, after the Q14-Q16 key fixes.** All re-scored with the same final scorer. "Critical" = weights, counts, dates/times, date_source, missing items.

  | Run | Prompt | Critical misses | Other misses | Courses clean on critical |
  |---|---|---|---|---|
  | 2 | general rules added | 15 | 6 | 8/12 |
  | 3 | + blanket deadlines, child weights | 6 | 12 | 10/12 |
  | 4 | + relative due dates done in code | 13 | 25 | 9/12 |
  | 5 | same prompt as run 4 | 26 | 22 | 7/12 |

  - **The bar (12/12) is not met.** Runs 4 and 5 used the same prompt, so the gap between them is Haiku's own inconsistency.
  - **Always right:** weights add up to 100% in every checked run.
  - **Comes and goes:** due dates/times (COMS 363 times in runs 2 and 4; ENSF 300 and ENGG 481 quiz due dates in run 5), item counts (ENDG 319, ENSF 380 in run 5), ENGG 481 project parts grouped as one 35% component (run 5).
  - **Made worse by the run 4 prompt:** "child weight = null when items are dropped" (ENSF 300, 5 misses per run) and the new `in_class` wording (ENSF 338, MATH 271, quizzes). Reword both before the next run.
  - **Scorer changes:** leaving `modality` blank where the key says "online" is a warning; plurals and "laboratory"/"lab" now match in names.
  - **Possible key errors, not changed (Q17).**
- **2026-12-18, 17 outlines (5 new Fall 2026 ones: ENSF 460/461/462/480, ECON 209), Haiku at `high` effort.** Keys for the new five were written by hand before any model saw them. Every mismatch was checked against the PDF.
  - **Runs 15-16 (same day), after moving the remaining maths out of the prompt:** 16 and 15 of 17. Skipped weeks and dropped counts were right every time. Misses: ENSF 300 quizzes had no closing date in run 16 (the outline only says "24 hour window", so Haiku had been calculating it), ENGG 481 project parts grouped into one 35% item (same weights and dates; the scorer now accepts that), ENSF 461 final marked in-class.
  - **Runs 18-19 (2026-12-19):** 15 and 15 of 17 as printed. Every weight, count and date was right; misses were the ENSF 300 quiz closing time (both runs) and one in-class label each (ENSF 461 final, ENSF 381 labs). A `window_hours` field was tried and removed: Haiku never filled it for ENSF 300. Code now finds "24 hour window" in the PDF text (`fillWindows`).
  - **Re-graded with the final code (runs 10-16, 18, 19):** 17, 17, 17, 16, 17, 17, 16, 16, 16. The only misses left are in-class labels, so **all critical fields are right on all 17 in all nine runs**. Caveats: these are the outlines we tuned on, the code was fixed after seeing the misses, and the final prompt (runs 18-19 minus `window_hours`) has not had its own paid run.
  - **Blind first try on the new five (run 6):** 2 of 5 perfect once key and scorer mistakes were fixed (ENSF 461, 480). Real misses: ENSF 460 quiz skip weeks, ENSF 462 lab start times, ECON 209 "must pass". These five have since been used to tune the prompt, so they are **no longer a hold-out set**.
  - **Last five runs (10-14), same final key and scorer:** 17, 17, 17, 16, 16 of 17 perfect. The original 12 were perfect in all five. Only 13 and 14 share the exact final prompt.
  - **The two misses:** ENSF 460 assignments put on a weekly pattern once (the outline gives no real dates), ENSF 480 project marked in-class once.
  - These are re-graded scores. As printed at the time: 16, 17, 15, 14, 15. Cost US$0.14 per 17 outlines (~$0.008 each), ~20-60 s per outline.
  - **What helped:** `high` effort, and moving arithmetic and lookups into code (D45).
  - **UofC usernames stop at 20 characters** (`gayashani.witharanag@`), and Haiku tends to "complete" them. Code checks emails against the PDF text.
- **2026-12-19: owner accepted this accuracy and skipped the hold-out test.** There is no score on unseen outlines, so don't claim one. Optional later: 3 public UofC outlines (~3 cents).
