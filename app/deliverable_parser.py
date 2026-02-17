import re
from typing import Any

PERCENT_RE = re.compile(r"\b(\d{1,3})\s*%\b")
MMDD_RE = re.compile(r"\b(\d{1,2})/(\d{1,2})\b")
MONTH_DATE_RE = re.compile(
    r"\b(January|February|March|April|May|June|July|August|September|October|November|December)"
    r"(?:\s+the)?\s+(\d{1,2})(?:st|nd|rd|th)?\b",
    re.IGNORECASE
)

ANCHORS = [
    "final project",
    "midterm",
    "lab",
    "lab assignments",
    "assignments",
    "review assessment",
    "quiz",
    "final exam",
    "final examination",
    "exam",
]

IGNORE_PHRASES = [
    "reappraisal",
    "use of calculators",
    "intellectual property",
    "missed",
    "no electronic devices",
    "schedule",
]

def _clean(s: str) -> str:
    return " ".join((s or "").strip().split())

def _title_from_text(t: str) -> str:
    low = t.lower()
    if "final project" in low:
        return "Final Project"
    if "midterm" in low:
        return "Midterm"
    if "lab" in low:
        return "Lab Assignments"
    if "review assessment" in low:
        return "Review Assessments"
    if "final exam" in low or "final examination" in low:
        return "Final Exam"
    if "quiz" in low:
        return "Quizzes"
    if "assignment" in low:
        return "Assignments"
    return "Other"

def extract_deliverables(text: str) -> dict[str, Any]:
    raw_lines = [l for l in text.split("\n")]
    lines = [_clean(l) for l in raw_lines]
    lines = [l for l in lines if l]

    parsed: list[dict[str, Any]] = []
    unparsed: list[str] = []

    def find_percent(s: str):
        m = PERCENT_RE.search(s)
        return int(m.group(1)) if m else None

    def find_dates(s: str):
        dates = []
        md = MONTH_DATE_RE.search(s)
        if md:
            dates.append(f"{md.group(1).title()} {int(md.group(2))}")
        for mm, dd in MMDD_RE.findall(s):
            dates.append(f"{int(mm)}/{int(dd)}")
        return dates

    # sliding window: current line + next 2 lines
    for i in range(len(lines)):
        window = " ".join(lines[i:i+3])
        low = window.lower()

        if any(p in low for p in IGNORE_PHRASES):
            continue
        if not any(a in low for a in ANCHORS):
            continue

        weight = find_percent(window)
        dates = find_dates(window)

        title = _title_from_text(window)

        if weight is None and len(dates) == 0:
            # keep the original single line as unparsed evidence
            unparsed.append(lines[i])
            continue

        parsed.append({
            "title": title,
            "weight_percent": weight,
            "due_dates": dates,
            "evidence": window
        })

    # Deduplicate by (title, weight, dates)
    seen = set()
    unique = []
    for it in parsed:
        key = (it["title"], it["weight_percent"], tuple(it["due_dates"]))
        if key not in seen:
            seen.add(key)
            unique.append(it)

    return {"parsed": unique, "unparsed": unparsed}
