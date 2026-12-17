import re
from collections import Counter
from typing import Any, Optional

from pdfminer.pdfcolor import name

from app.pdf_tables import extract_tables_from_pdf
from app.pdf_text import extract_text_from_pdf
from app.table_normalizer import (
    normalize_assessment_table,
    normalize_grade_scale_table,
    normalize_midterm_activity_table,
)

# ---------- small helpers ----------
def _clean(s: str) -> str:
    return " ".join((s or "").strip().split())

def _normalize_component(comp: str) -> str:
    c = _clean(comp).lower()
    # stop common “spillover” tails
    c = re.sub(r"\s+in\s+order.*$", "", c)
    c = re.sub(r"\s+to\s+pass.*$", "", c)
    c = re.sub(r"\s+as\s+a\s+whole.*$", "", c)
    return _clean(c)

def _norm_cell(c: str) -> str:
    return re.sub(r"\s+", " ", (c or "").strip().lower())


def _unique_preserve(seq: list[str]) -> list[str]:
    seen = set()
    out = []
    for x in seq:
        key = (x or "").strip().lower()
        if key and key not in seen:
            seen.add(key)
            out.append(x)
    return out


def _row_has_any(row: list[str], needles: list[str]) -> bool:
    row_n = " | ".join(_norm_cell(c) for c in row)
    return any(n in row_n for n in needles)


def _has_any_trigger(text: str, triggers: list[str]) -> bool:
    low = (text or "").lower()
    return any(t in low for t in triggers)


# ---------- date parsing & normalization ----------
MONTHS = r"(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)"
MONTH_DATE_RE = re.compile(
    rf"\b{MONTHS}\.?\s+(\d{{1,2}})(?:\s*,?\s*(\d{{4}}))?\b",
    re.IGNORECASE,
)
DATE_DD_MONTH_RE = re.compile(
    rf"\b(\d{{1,2}})\s+{MONTHS}\.?(?:\s+(\d{{4}}))?\b",
    re.IGNORECASE,
)
DATE_ISO_RE = re.compile(r"\b(\d{4})-(\d{2})-(\d{2})\b")
DATE_SLASH_RE = re.compile(r"\b(\d{1,2})/(\d{1,2})/(\d{2,4})\b")
YEAR_RE = re.compile(r"\b(20\d{2})\b")

_MONTH_MAP = {
    "jan": 1, "january": 1,
    "feb": 2, "february": 2,
    "mar": 3, "march": 3,
    "apr": 4, "april": 4,
    "may": 5,
    "jun": 6, "june": 6,
    "jul": 7, "july": 7,
    "aug": 8, "august": 8,
    "sep": 9, "sept": 9, "september": 9,
    "oct": 10, "october": 10,
    "nov": 11, "november": 11,
    "dec": 12, "december": 12,
}


def infer_primary_year(text: str) -> Optional[int]:
    years = [int(y) for y in YEAR_RE.findall(text or "")]
    if not years:
        return None
    return Counter(years).most_common(1)[0][0]


def _ymd(y: int, m: int, d: int) -> Optional[str]:
    if not (1 <= m <= 12 and 1 <= d <= 31 and 1900 <= y <= 2100):
        return None
    return f"{y:04d}-{m:02d}-{d:02d}"


def extract_any_dates_as_iso(text: str, default_year: Optional[int]) -> list[str]:
    s = text or ""
    out: list[str] = []

    for y, mo, d in DATE_ISO_RE.findall(s):
        iso = _ymd(int(y), int(mo), int(d))
        if iso:
            out.append(iso)

    for mo, d, y in DATE_SLASH_RE.findall(s):
        y_int = int(("20" + y) if len(y) == 2 else y)
        iso = _ymd(y_int, int(mo), int(d))
        if iso:
            out.append(iso)

    for m in MONTH_DATE_RE.finditer(s):
        mon_raw = (m.group(1) or "").lower().rstrip(".")
        day = int(m.group(2))
        year = m.group(3)
        mon = _MONTH_MAP.get(mon_raw)
        y = int(year) if year else default_year
        if mon and y:
            iso = _ymd(y, mon, day)
            if iso:
                out.append(iso)

    for m in DATE_DD_MONTH_RE.finditer(s):
        day = int(m.group(1))
        mon_raw = (m.group(2) or "").lower().rstrip(".")
        year = m.group(3)
        mon = _MONTH_MAP.get(mon_raw)
        y = int(year) if year else default_year
        if mon and y:
            iso = _ymd(y, mon, day)
            if iso:
                out.append(iso)

    return _unique_preserve(out)


def normalize_single_date_field_to_iso(s: str, default_year: Optional[int]) -> Optional[str]:
    dates = extract_any_dates_as_iso(s or "", default_year)
    return dates[0] if dates else None


# ---------- emails & people ----------
EMAIL_RE = re.compile(r"\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b", re.IGNORECASE)


def guess_contact_role(email: str, context: str) -> str:
    e = (email or "").lower()
    c = (context or "").lower()

    if any(k in c for k in ["accommodation", "accessibility", "student accessibility", "disability", "sas"]):
        return "accommodations"
    if "science@ucalgary.ca" in e or "preferably 10 business days" in c:
        return "accommodations"

    if any(k in c for k in ["instructor", "professor", "prof.", "dr ", "dr.", "course instructor"]):
        return "instructor"

    if any(k in c for k in ["teaching assistant", " ta ", "tutorial", "tut "]):
        return "ta"

    if any(k in e for k in ["admin", "mathadmin", "dept", "department"]):
        return "admin"
    if any(k in c for k in ["department", "office", "administrator", "admin"]):
        return "admin"

    return "generic"


def extract_people(text: str) -> dict[str, Any]:
    lines = [_clean(l) for l in (text or "").split("\n") if _clean(l)]
    people: list[dict[str, Any]] = []

    for i, line in enumerate(lines):
        for email in EMAIL_RE.findall(line):
            context = " ".join(lines[max(0, i - 1) : min(len(lines), i + 2)])
            role = guess_contact_role(email, context)
            people.append({"email": email, "context": context, "role": role})

    role_rank = {"instructor": 4, "ta": 3, "admin": 2, "accommodations": 2, "generic": 1}
    by_email: dict[str, dict[str, Any]] = {}
    for p in people:
        key = p["email"].lower()
        if key not in by_email:
            by_email[key] = p
        else:
            if role_rank.get(p["role"], 0) > role_rank.get(by_email[key]["role"], 0):
                by_email[key] = p

    return {"contacts_found": list(by_email.values())}


# ---------- text-based extractors ----------
def extract_due_dates_from_text(text: str, default_year: Optional[int]) -> dict[str, list[str]]:
    lines = [_clean(l) for l in (text or "").split("\n") if _clean(l)]

    assignment_due_dates: list[str] = []
    quiz_weeks: list[str] = []

    for line in lines:
        low = line.lower()

        if any(k in low for k in ["assignment due", "assignments due", "assignments:", "assignment:"]):
            assignment_due_dates += extract_any_dates_as_iso(line, default_year)

        if "quiz" in low and ("week of" in low or "weeks of" in low or "due" in low):
            quiz_weeks += extract_any_dates_as_iso(line, default_year)

    return {
        "assignment_due_dates": _unique_preserve(assignment_due_dates),
        "quiz_weeks": _unique_preserve(quiz_weeks),
    }


def extract_minimum_requirements(text: str) -> list[dict[str, Any]]:
    t = " ".join(_clean(l) for l in (text or "").split("\n") if _clean(l))
    rules: list[dict[str, Any]] = []

    # ---- percent thresholds on specific components ----
    for m in re.finditer(
        r"\b(?:at\s+least|minimum|necessary)\s+to\s+(?:earn|obtain|achieve|get|score)\s+(\d{1,3})\s*%\s+on\s+the\s+([a-z][a-z \-/]{2,60})\b",
        t,
        re.IGNORECASE,
    ):
        rules.append({
            "type": "min_component_percent",
            "component": _normalize_component(m.group(2)),
            "min_percent": int(m.group(1)),
            "evidence": m.group(0),
        })

    for m in re.finditer(
        r"\b(\d{1,3})\s*%\s+on\s+the\s+([a-z][a-z \-/]{2,60})\s+(?:exam\s+)?(?:in\s+order\s+to|to)\s+pass\b",
        t,
        re.IGNORECASE,
    ):
        rules.append({
            "type": "min_component_percent",
            "component": _normalize_component(m.group(2)),
            "min_percent": int(m.group(1)),
            "evidence": m.group(0),
        })

    for m in re.finditer(
        r"\bminimum\s+(?:of\s+)?(\d{1,3})\s*%\s+(?:in|on)\s+the\s+([a-z][a-z \-/]{2,60})\s+(?:component\s+)?(?:is\s+)?required\s+(?:in\s+order\s+to|to)\s+pass\b",
        t,
        re.IGNORECASE,
    ):
        rules.append({
            "type": "min_component_percent",
            "component": _normalize_component(m.group(2)),
            "min_percent": int(m.group(1)),
            "evidence": m.group(0),
        })

    for m in re.finditer(
        r"\bmust\s+(?:obtain|earn|achieve|get|score)\s+(?:at\s+least\s+)?(\d{1,3})\s*%\s+(?:in|on)\s+the\s+([a-z][a-z \-/]{2,60})\b",
        t,
        re.IGNORECASE,
    ):
        rules.append({
            "type": "min_component_percent",
            "component": _normalize_component(m.group(2)),
            "min_percent": int(m.group(1)),
            "evidence": m.group(0),
        })

    # ---- letter thresholds on components ----
    for m in re.finditer(
        r"\b(A\+|A-|A|B\+|B-|B|C\+|C-|C|D\+|D)\s+or\s+better\s+(?:in|on)\s+the\s+([a-z][a-z \-/]{2,60})\s+(?:exam\s+)?is\s+required\s+(?:in\s+order\s+to|to)\s+pass\b",
        t,
        re.IGNORECASE,
    ):
        rules.append({
            "type": "min_component_letter",
            "component": _normalize_component(m.group(2)),
            "min_letter": m.group(1).upper(),
            "evidence": m.group(0),
        })

    # ---- must pass a component ----
    for m in re.finditer(
        r"\bmust\s+pass\s+the\s+([a-z][a-z \-/]{2,60}?)\s+(?:in\s+order\s+to|to)\s+pass\b",
        t,
        re.IGNORECASE,
    ):
        rules.append({
            "type": "must_pass_component",
            "component": _normalize_component(m.group(1)),
            "evidence": m.group(0),
        })

    # ---- must attempt all components to pass ----
    for m in re.finditer(
        r"\bmust\s+attempt\s+all\s+([a-z][a-z \-/]{2,60})\s+(?:in\s+order\s+to|to)\s+pass\b",
        t,
        re.IGNORECASE,
    ):
        rules.append({
            "type": "must_complete",
            "component": f"all {_clean(m.group(1)).lower()}",
            "evidence": m.group(0),
        })

    # ---- must complete/submit all X to pass ----
    for m in re.finditer(
        r"\ball\s+([a-z][a-z \-/]{2,60})\s+must\s+be\s+(submitted|completed|attempted)\s+(?:in\s+order\s+to|to)\s+pass\b",
        t,
        re.IGNORECASE,
    ):
        verb = (m.group(2) or "").lower()
        rtype = "must_submit" if verb == "submitted" else "must_complete"
        rules.append({
            "type": rtype,
            "component": f"all {_clean(m.group(1)).lower()}",
            "evidence": m.group(0),
        })

    # ---- minimum weighted averages / overall thresholds ----
    for m in re.finditer(
        r"\bminimum\s+(?:overall\s+)?(?:weighted\s+)?average\s+of\s+(\d{1,3})\s*%\s+(?:is\s+)?required\s+(?:in\s+order\s+to|to)\s+pass\b",
        t,
        re.IGNORECASE,
    ):
        rules.append({
            "type": "weighted_average_min",
            "scope": "overall average",
            "min_percent": int(m.group(1)),
            "evidence": m.group(0),
        })

    for m in re.finditer(
        r"\bminimum\s+(?:exam|examination)s?\s+(?:weighted\s+)?average\s+of\s+(\d{1,3})\s*%\s+(?:is\s+)?required\s+(?:in\s+order\s+to|to)\s+pass\b",
        t,
        re.IGNORECASE,
    ):
        rules.append({
            "type": "weighted_average_min",
            "scope": "exam average",
            "min_percent": int(m.group(1)),
            "evidence": m.group(0),
        })

    # ---- explicit fail conditions ----
    for m in re.finditer(
        r"\bfailure\s+to\s+(?:write|complete|submit|attend)\s+the\s+([a-z][a-z \-/]{2,60})\s+(?:will\s+)?(?:result\s+in|results\s+in)\s+(?:a\s+)?(?:fail|f\b)\b",
        t,
        re.IGNORECASE,
    ):
        rules.append({
            "type": "fail_if_not_met",
            "message": f"Failure to {_clean(m.group(1))} results in a fail",
            "evidence": m.group(0),
        })

    # de-dupe (semantic key, not evidence string)
    deduped: list[dict[str, Any]] = []
    seen: set[tuple] = set()

    for r in rules:
        rtype = r.get("type")
        if rtype == "min_component_percent":
            key = (rtype, r.get("component"), r.get("min_percent"))
        elif rtype == "min_component_letter":
            key = (rtype, r.get("component"), r.get("min_letter"))
        elif rtype == "weighted_average_min":
            key = (rtype, r.get("scope"), r.get("min_percent"))
        elif rtype == "fail_if_not_met":
            key = (rtype, r.get("message"))
        else:
            key = (rtype, r.get("component"))

        if key not in seen:
            seen.add(key)
            deduped.append(r)

    return deduped



# ---------- text fallback: assessments ----------
# Handles both:
#   "Midterm Test 1 ... 15%"
# and OCR/table-mash lines like:
#   "all 50%Final Examination"
ASSESS_BEFORE_RE = re.compile(
    # allow things like "Midterm Test 2 1-5 15%" and "Lab Assignments all 20%"
    r"(?P<name>[A-Za-z][A-Za-z0-9 /&\-\(\)]{2,}?(?:\s+\d+(?:-\d+)?)?(?:\s+all)?)\s*(?:-|:)?\s*(?P<w>\d{1,3})\s*%\b",
    re.IGNORECASE,
)

# allow NO SPACE after % (e.g. "50%Final Examination")
ASSESS_AFTER_RE = re.compile(
    r"\b(?P<w>\d{1,3})\s*%(?P<name>[A-Za-z][A-Za-z0-9 /&\-\(\)]{2,}?)\b",
    re.IGNORECASE,
)

_JUNK_NAMES = {
    "all",
    "total",
    "t",
    "mark",
    "total mark",
    "total mark (t)",
    "letter grade",
    # common accidental captures
    "on",
    "in",
    "of",
    "the",
}

# words that strongly suggest it's a real assessment component label
_COMPONENT_HINTS = (
    "exam", "examination", "final", "midterm", "test", "quiz",
    "assignment", "lab", "project", "participation", "tutorial", "homework"
)

# phrases that indicate this is a PASS REQUIREMENT sentence, not an assessment weight row
_PASS_SENTENCE_HINTS = (
    "in order to pass",
    "to pass the course",
    "necessary to earn",
    "required to pass",
)


def _normalize_assessment_name(name: str) -> str:
    n = _clean(name)

    # drop trailing "all" in things like "Lab Assignments all"
    n = re.sub(r"\s+\ball\b\s*$", "", n, flags=re.IGNORECASE)

    # drop trailing range markers like "1-5" or "1-4"
    n = re.sub(r"\s+\d+\s*-\s*\d+\s*$", "", n, flags=re.IGNORECASE)


    # strip leading grade-scale/table noise if it gets glued on
    n = re.sub(r"^(?:letter\s+grade\s+)?(?:total\s+mark\s*\(t\)\s*)?", "", n, flags=re.IGNORECASE)

    return _clean(n)


def _looks_like_real_component(name: str) -> bool:
    n = _clean(name).strip()
    if len(n) < 4:
        return False
    low = n.lower()
    if low in _JUNK_NAMES:
        return False
    # reject single generic words that aren't components
    if low in {"final", "midterm"}:
        return False
    # require at least one hint keyword
    return any(h in low for h in _COMPONENT_HINTS)


def extract_assessments_from_text(text: str) -> list[dict[str, Any]]:
    lines = [_clean(l) for l in (text or "").split("\n") if _clean(l)]
    items: list[dict[str, Any]] = []

    for line in lines:
        low = line.lower()

        # skip pass-requirement sentences that contain a percent
        if any(p in low for p in _PASS_SENTENCE_HINTS):
            continue

        # only consider lines likely about assessment weights
        if not any(k in low for k in ["%", "weight", "worth", "grading", "evaluation"]):
            continue

        # recovery for the ENCM369 mash: "all 50%Final Examination"
        if "final examination" in low and "%" in low:
            m = re.search(r"\b(\d{1,3})\s*%", low)
            if m:
                w = int(m.group(1))
                if 0 < w <= 100:
                    items.append({
                        "component": "Final Examination",
                        "weight_percent": w,
                        "evidence": line,
                        "source": "text_regex",
                        "due_date_iso": None,
                        "due_date_status": "unspecified",
                    })
                    continue

        # 1) "Name ... 15%"
        for m in ASSESS_BEFORE_RE.finditer(line):
            name = _normalize_assessment_name(m.group("name"))
            w = int(m.group("w"))

            if not _looks_like_real_component(name):
                continue

            if 0 < w <= 100:
                items.append({
                    "component": name,
                    "weight_percent": w,
                    "evidence": line,
                    "source": "text_regex",
                    "due_date_iso": None,
                    "due_date_status": "unspecified",
                })

        # 2) "50%Final Examination" (no space)
        for m in ASSESS_AFTER_RE.finditer(line):
            name = _normalize_assessment_name(m.group("name"))
            w = int(m.group("w"))

            if name.lower() == "final" and "final examination" in low:
                name = "Final Examination"

            if not _looks_like_real_component(name):
                continue

            if 0 < w <= 100:
                items.append({
                    "component": name,
                    "weight_percent": w,
                    "evidence": line,
                    "source": "text_regex",
                    "due_date_iso": None,
                    "due_date_status": "unspecified",
                })

    # ---- table-walk fallback (handles split lines like: "Midterm Test 2" + "1-5" + "15%") ----
    percent_only = re.compile(r"^\s*(\d{1,3})\s*%\s*$")
    range_only = re.compile(r"^\s*\d+\s*-\s*\d+\s*$")

    for i, line in enumerate(lines):
        name = _normalize_assessment_name(line)
        if not _looks_like_real_component(name):
            continue

        # look ahead a few rows for a standalone percent (skip "all" and ranges)
        for j in range(i + 1, min(i + 6, len(lines))):
            nxt = lines[j].strip()
            if not nxt:
                continue
            if nxt.lower() == "all":
                continue
            if range_only.match(nxt):
                continue

            pm = percent_only.match(nxt)
            if pm:
                w = int(pm.group(1))
                if 0 < w <= 100:
                    items.append({
                        "component": name,
                        "weight_percent": w,
                        "evidence": " | ".join(lines[i : j + 1]),
                        "source": "text_table_walk",
                        "due_date_iso": None,
                        "due_date_status": "unspecified",
                    })
                break

    # de-dupe
    out: list[dict[str, Any]] = []
    seen: set[tuple[str, int]] = set()
    for it in items:
        key = ((it.get("component") or "").strip().lower(), int(it.get("weight_percent") or 0))
        if key[0] and key[1] and key not in seen:
            seen.add(key)
            out.append(it)

    return out


# ---------- text fallback: grade scale (list form) ----------
GRADE_RANGE_RE = re.compile(
    r"\b(?P<letter>A\+|A-|A|B\+|B-|B|C\+|C-|C|D\+|D|F)\b\D{0,10}(?P<lo>\d{1,3})\s*[-–]\s*(?P<hi>\d{1,3})\b",
    re.IGNORECASE,
)


def extract_grade_scale_from_text(text: str) -> dict[str, Any]:
    lines = [_clean(l) for l in (text or "").split("\n") if _clean(l)]
    scale: list[dict[str, Any]] = []

    for line in lines:
        low = line.lower()
        if "grade" not in low and not any(g in line for g in ["A+", "A-", "B+", "B-", "C+", "C-"]):
            continue
        for m in GRADE_RANGE_RE.finditer(line):
            lo = int(m.group("lo"))
            hi = int(m.group("hi"))
            if 0 <= lo <= 100 and 0 <= hi <= 100 and lo <= hi:
                scale.append({
                    "letter": m.group("letter").upper(),
                    "min_percent": lo,
                    "max_percent": hi,
                })

    out: list[dict[str, Any]] = []
    seen = set()
    for s in scale:
        key = (s["letter"], s["min_percent"], s["max_percent"])
        if key not in seen:
            seen.add(key)
            out.append(s)

    return {"scale": out} if out else {}


def grade_scale_list_to_mapping(scale_obj: dict[str, Any]) -> dict[str, int]:
    out: dict[str, int] = {}
    for row in (scale_obj or {}).get("scale", []):
        letter = (row.get("letter") or "").strip().upper()
        lo = row.get("min_percent")
        if letter and isinstance(lo, int):
            out[letter] = min(out.get(letter, lo), lo) if letter in out else lo
    return out


# ---------- table selection ----------
def classify_tables(tables: list[dict[str, Any]]) -> dict[str, Any]:
    assessment_rows = None
    grade_scale_rows = None
    midterm_activity_rows = None
    schedule_tables: list[dict[str, Any]] = []

    for t in tables:
        rows = t.get("rows") or []
        if not rows:
            continue

        header = rows[0]

        if _row_has_any(header, ["activity"]) and _row_has_any(header, ["date", "time"]):
            if _row_has_any(header, ["duration"]) or _row_has_any(header, ["location"]):
                midterm_activity_rows = rows
                continue

        top = rows[:2]
        flat = " ".join(_norm_cell(c) for r in top for c in r)
        tokens = set(flat.split())
        if any(g in tokens for g in ["a+", "a", "a-", "b+", "b", "b-", "c+", "c", "c-"]):
            if any(k in flat for k in ["%", "gpa", "range", "percent"]):
                grade_scale_rows = rows
                continue

        if _row_has_any(header, ["weight", "%"]) and _row_has_any(header, ["component", "assessment", "item"]):
            assessment_rows = rows
            continue

        if len(rows) >= 2:
            hdr2 = rows[1]
            if _row_has_any(hdr2, ["weight", "%"]) and _row_has_any(hdr2, ["component", "assessment", "item"]):
                assessment_rows = rows[1:]
                continue

        schedule_tables.append(t)

    return {
        "assessment_rows": assessment_rows,
        "grade_scale_rows": grade_scale_rows,
        "midterm_activity_rows": midterm_activity_rows,
        "schedule_tables": schedule_tables,
    }


# ---------- display: pass requirements bullets ----------
def build_pass_requirements_display(sections: dict[str, Any]) -> dict[str, Any]:
    extracted_rules = sections.get("pass_requirements") or []

    bullets: list[str] = []

    for r in extracted_rules:
        rtype = r.get("type")

        if rtype == "min_component_percent":
            comp = (r.get("component") or "").strip()
            mp = r.get("min_percent")
            if comp and isinstance(mp, int):
                bullets.append(f"At least {mp}% on the {comp}")

        elif rtype == "min_component_letter":
            comp = (r.get("component") or "").strip()
            ml = (r.get("min_letter") or "").strip()
            if comp and ml:
                bullets.append(f"At least {ml} on the {comp}")

        elif rtype == "must_pass_component":
            comp = (r.get("component") or "").strip()
            if comp:
                bullets.append(f"Must pass the {comp}")

        elif rtype == "must_complete":
            comp = (r.get("component") or "").strip()
            if comp:
                bullets.append(f"Must complete {comp}")

        elif rtype == "must_submit":
            comp = (r.get("component") or "").strip()
            if comp:
                bullets.append(f"Must submit {comp}")

        elif rtype == "weighted_average_min":
            mp = r.get("min_percent")
            scope = (r.get("scope") or "").strip()
            if isinstance(mp, int) and scope:
                bullets.append(f"At least {mp}% {scope}")

        elif rtype == "fail_if_not_met":
            msg = (r.get("message") or "").strip()
            if msg:
                bullets.append(msg)

    # de-dupe while preserving order
    seen = set()
    deduped: list[str] = []
    for b in bullets:
        k = b.lower()
        if k not in seen:
            seen.add(k)
            deduped.append(b)

    if not deduped:
        deduped.append("No explicit passing requirements were detected in the outline text.")

    return {
        "title": "Requirements for passing the course:",
        "bullets": deduped,
        "derived": True,
    }



# ---------- orchestrator ----------
def build_outline_sections(
    file_path: str,
    max_pages_tables: int = 15,
    default_year: Optional[int] = None,
) -> dict[str, Any]:
    tables = extract_tables_from_pdf(file_path, max_pages=max_pages_tables)
    text = extract_text_from_pdf(file_path, max_pages=None)

    inferred_year = default_year if default_year is not None else infer_primary_year(text)

    classified = classify_tables(tables)

    assessment_items: list[dict[str, Any]] = []
    if classified["assessment_rows"]:
        assessment_items = normalize_assessment_table(classified["assessment_rows"])
    if not assessment_items:
        assessment_items = extract_assessments_from_text(text)

    for item in assessment_items:
        dd = item.get("due_date") or ""
        dd_low = dd.lower()
        iso = normalize_single_date_field_to_iso(dd, inferred_year)

        if iso:
            item["due_date_iso"] = iso
            item["due_date_status"] = "fixed"

        elif "ongoing" in dd_low:
            item["due_date_iso"] = None
            item["due_date_status"] = "ongoing"

        elif (
            "final exam" in (item.get("component", "").lower())
            or "registrar" in (item.get("component", "").lower())
            or "final exams schedule" in dd_low
        ):
            item["due_date_iso"] = None
            item["due_date_status"] = "external_schedule"
            item["notes"] = "See Final Exam Information section."


        else:
            item["due_date_iso"] = None
            item["due_date_status"] = "unspecified"

    grade_scale: dict[str, Any] = {}
    if classified["grade_scale_rows"]:
        grade_scale = normalize_grade_scale_table(classified["grade_scale_rows"])
    if not grade_scale:
        gs = extract_grade_scale_from_text(text)
        grade_scale = grade_scale_list_to_mapping(gs)

    midterm_info = None
    if classified["midterm_activity_rows"]:
        midterm_info = normalize_midterm_activity_table(classified["midterm_activity_rows"])
        dt = (midterm_info or {}).get("date_time") or ""
        iso = normalize_single_date_field_to_iso(dt, inferred_year)
        if iso:
            midterm_info["date_iso"] = iso

    dates = extract_due_dates_from_text(text, inferred_year)
    requirements = extract_minimum_requirements(text)
    people = extract_people(text)

    sections = {
        "people": people,
        "assessment": {"assessment_items": assessment_items},
        "important_dates": {
            "assignment_due_dates": dates["assignment_due_dates"],
            "quiz_weeks": dates["quiz_weeks"],
            "midterm_info": midterm_info,
        },
        "grade_scale": grade_scale,
        "pass_requirements": requirements,
        "schedule_tables_raw": classified["schedule_tables"],
        "debug": {
            "tables_found": len(tables),
            "inferred_year": inferred_year,
            "flags": [],
        },
    }

    has_final = any(
        ("final exam" in (it.get("component", "").lower())) or ("registrar" in (it.get("component", "").lower()))
        for it in assessment_items
    )
    if has_final:
        sections["final_exam_info"] = {
            "title": "Final Exam Information",
            "message": (
                "Final exam dates and locations are NOT listed in course outlines "
                "at the University of Calgary.\n\n"
                "They are posted approximately one month after the term begins "
                "in the Student Centre (my.ucalgary.ca) inside the "
                "Exams & Grades section.\n\n"
                "Always check the Student Centre for your official final exam "
                "date, time, and location."
            ),
            "source": "system_hardcoded",
        }

    sections["pass_requirements_display"] = build_pass_requirements_display(sections)

    debug_flags: list[str] = []

    if _has_any_trigger(text, ["quiz", "midterm", "final", "assignment", "lab", "project", "worth", "weight", "%"]) and not assessment_items:
        debug_flags.append("assessment_missing_but_triggers_present")

    any_date_anywhere = bool(extract_any_dates_as_iso(text, inferred_year))
    if any_date_anywhere and not (dates["assignment_due_dates"] or dates["quiz_weeks"] or midterm_info):
        debug_flags.append("dates_missing_but_dates_exist_in_pdf")

    sections["debug"]["flags"] = debug_flags

    return sections
