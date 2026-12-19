# CourseIQ: Planning Docs

These docs plan **CourseIQ v4**: turning the current client-side app (every user brings their own Gemini key) into a full-stack app on Azure that uses **one owner-held Claude API key**, **login by emailed code (UofC addresses)**, and **admin-set semester dates**.

**Status (2026-12-19):** built and live at https://courseiq.ca. These are the planning notes from along the way; where they differ from the code, the code is right.

## The goal in one paragraph

CourseIQ is a small student project for University of Calgary students. It runs **non-stop** on free tiers until about December 2027, with a hard budget of **$5/month**: Postgres Flexible Server B1MS is free for 12 months, and App Service's free tier is always free.

## Read in this order

| # | Doc | What's in it |
|---|---|---|
| 01 | [Product spec](01-product-spec.md) | What v4 does, for whom, what's out of scope |
| 02 | [Architecture](02-architecture.md) | Azure, Node, Postgres, Claude Haiku, emailed-code login, domain, deploy |
| 03 | [Data model](03-data-model.md) | Database tables |
| 04 | [API spec](04-api-spec.md) | Server endpoints, error codes, the parse pipeline |
| 05 | [Cost & abuse protection](05-cost-and-abuse.md) | Quotas, upload limits, spend caps, Azure budget |
| 06 | [Build plan](06-build-plan.md) | Phases in order, each with a "done when" check |
| 07 | [Decision log](07-decision-log.md) | Every decision made in planning and **why** (the conversation, condensed) |
| 08 | [Open questions](08-open-questions.md) | ❓ Questions for the owner, with the answers so far |

## Where we left off

See [06-build-plan.md](06-build-plan.md): each finished phase has a "Done" note. "Current Status" in `CLAUDE.md` is the short version.
