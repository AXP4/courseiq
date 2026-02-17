import re
from typing import Any

# ---------- helpers ----------
def _clean(s: str) -> str:
    return " ".join((s or "").strip().split())

def _find_block(lines: list[str], start_pat: str, end_pat: str | None = None) -> tuple[int, int]:
    """
    Returns (start_index, end_index_exclusive) for a block.
    start_pat must match a line; block starts AFTER that line.
    If end_pat is provided, block ends BEFORE the first matching line after start.
    If end_pat is None, block ends at end of file.
    """
    start_idx = -1
    for i, line in enumerate(lines):
        if re.search(start_pat, line, re.IGNORECASE):
            start_idx = i + 1
            break
    if start_idx == -1:
        return (-1, -1)

    if end_pat is None:
        return (start_idx, len(lines))

    for j in range(start_idx, len(lines)):
        if re.search(end_pat, lines[j], re.IGNORECASE):
            return (start_idx, j)
    return (start_idx, len(lines))

# ---------- core parsing ----------
WEIGHT_RE = re.compile(r"\b(\d{1,3})\s*%\b")
YEAR_RE = re.compile(r"\b(20\d{2})\b")

# matches month-name dates like "January 30"
MONTH_DATE_RE = re.compile(
    r"\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2})\b",
    re.IGNORECASE
)

def parse_assessment_table(text: str) -> list[dict[str, Any]]:
    raw_lines = [l for l in text.split("\n")]
    lines = [_clean(l) for l in raw_lines]
    lines = [l for l in lines if l]

    # Try header-based block first (if it works)
    start, end = _find_block(
        lines,
        start_pat=r"\bComponent\b.*\bWeight\b",
        end_pat=r"^\d+\s"  # footnotes start with "1 " / "2 "
    )

    candidates: list[str] = []
    if start != -1:
        candidates = lines[start:end]
    else:
        # Fallback: scan entire document (table headers may be fragmented)
        candidates = lines

    # We'll parse using sliding windows so split rows still work
    items: list[dict[str, Any]] = []
    for i in range(len(candidates)):
        window = _clean(" ".join(candidates[i:i+3]))
        if not window:
            continue

        w = WEIGHT_RE.search(window)
        if not w:
            continue

        low = window.lower()

        # Keep only things that look like assessment rows
        if not any(k in low for k in ["assignment", "quiz", "midterm", "final", "exam", "registrar"]):
            continue

        weight = int(w.group(1))

        # component name guess
        if "midterm" in low:
            name = "Midterm"
        elif "quiz" in low:
            name = "Quizzes"
        elif "assignment" in low:
            name = "Assignments"
        elif "registrar" in low or ("final" in low and "exam" in low):
            name = "Final Exam"
        else:
            name = window[:w.start()].strip() or "Unknown"

        # due descriptor
        due = None
        md = MONTH_DATE_RE.search(window)
        if md:
            due = f"{md.group(1).title()} {int(md.group(2))}"
        else:
            for phrase in ["Ongoing", "TBD", "Final Exams Schedule", "Final Examination Schedule", "Final Exam Schedule"]:
                if phrase.lower() in low:
                    due = phrase
                    break

        items.append({
            "name": name,
            "weight": weight,
            "due": due,
            "due_detail": window,   # keep full evidence for now
            "evidence": window
        })

    # Deduplicate by (name, weight)
    seen = set()
    unique = []
    for it in items:
        key = (it["name"].lower(), it["weight"])
        if key not in seen:
            seen.add(key)
            unique.append(it)

    return unique


def parse_footnotes(text: str) -> dict[str, list[str]]:
    """
    Pull assignment due dates + quiz weeks from the footnote lines below the table.
    Looks for:
      - "Assignments due on January 30, February 13, ..."
      - "Quizzes are in Lab during the weeks of January 26, ..."
    """
    lines = [_clean(l) for l in text.split("\n")]
    lines = [l for l in lines if l]

    assignment_dates: list[str] = []
    quiz_weeks: list[str] = []

    for line in lines:
        low = line.lower()

        if "assignments due on" in low:
            assignment_dates = [f"{m.title()} {int(d)}" for (m, d) in MONTH_DATE_RE.findall(line)]
        if "quizzes" in low and "weeks of" in low:
            quiz_weeks = [f"{m.title()} {int(d)}" for (m, d) in MONTH_DATE_RE.findall(line)]

    return {
        "assignment_due_dates": assignment_dates,
        "quiz_weeks": quiz_weeks
    }

GRADE_ROW_RE = re.compile(r"^(A\+|A|A-|B\+|B|B-|C\+|C|C-|D\+|D)\s+(\d{1,3})\b")

def parse_grade_scale(text: str) -> dict[str, int]:
    # Works even if the table is squished into one line or broken into fragments
    pairs = re.findall(r"\b(A\+|A-|A|B\+|B-|B|C\+|C-|C|D\+|D)\s+(\d{1,3})\b", text)
    scale: dict[str, int] = {}

    for letter, num in pairs:
        val = int(num)
        # keep the best (usually duplicates won't happen, but safe)
        if letter not in scale or val > scale[letter]:
            scale[letter] = val

    return scale


def parse_requirements(text: str) -> list[dict[str, Any]]:
    """
    Parse special pass requirements like:
      - "must obtain at least 40% on the final exam to pass"
    Returns list of structured requirements.
    """
    t = " ".join(_clean(l) for l in text.split("\n") if _clean(l))
    reqs = []

    # minimum percent on final/midterm
    for m in re.finditer(r"at\s+least\s+(\d{1,3})\s*%\s+on\s+the\s+(final|midterm)", t, re.IGNORECASE):
        reqs.append({
            "type": "min_component_percent",
            "component": m.group(2).lower(),
            "min_percent": int(m.group(1)),
            "evidence": m.group(0)
        })

    # minimum percent to pass
    for m in re.finditer(r"minimum\s+of\s+(\d{1,3})\s*%\s+.*\bpass\b", t, re.IGNORECASE):
        reqs.append({
            "type": "min_overall_percent",
            "min_percent": int(m.group(1)),
            "evidence": m.group(0)
        })

    return reqs

def parse_ucalgary_outline(text: str) -> dict[str, Any]:
    assessment_items = parse_assessment_table(text)
    foot = parse_footnotes(text)
    grade_scale = parse_grade_scale(text)
    requirements = parse_requirements(text)

    return {
        "assessment_items": assessment_items,
        "assignment_due_dates": foot["assignment_due_dates"],
        "quiz_weeks": foot["quiz_weeks"],
        "grade_scale": grade_scale,
        "requirements": requirements
    }
