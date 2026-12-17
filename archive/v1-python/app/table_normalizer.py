import re
from typing import Any

def _clean(s: str) -> str:
    return " ".join((s or "").strip().split())

FOOTNOTE_RE = re.compile(r"\s+\d+$")  # trailing " 1" or " 2"

def normalize_assessment_table(table_rows: list[list[str]]) -> list[dict[str, Any]]:
    """
    Input: rows where row[0]..row[4] = Component, Weight, Due Date, Modality, Location
    Output: list of dicts with clean fields + parsed weight_percent
    """
    if not table_rows or len(table_rows) < 2:
        return []

    header = [c.lower() for c in table_rows[0]]
    expected = ["component", "weight", "due date", "modality", "location"]
    if header[:5] != expected:
        return []

    items = []
    for row in table_rows[1:]:
        # pad short rows
        row = (row + ["", "", "", "", ""])[:5]
        component, weight, due_date, modality, location = map(_clean, row)

        # remove trailing footnote numbers from component (e.g., "... 1")
        component = FOOTNOTE_RE.sub("", component)

        # parse weight percent int from "20%"
        weight_percent = None
        m = re.search(r"(\d{1,3})\s*%", weight)
        if m:
            weight_percent = int(m.group(1))

        items.append({
            "component": component,
            "weight_raw": weight,
            "weight_percent": weight_percent,
            "due_date": due_date,
            "modality": modality,
            "location": location
        })

    return items

def normalize_midterm_activity_table(table_rows: list[list[str]]) -> dict[str, Any] | None:
    """
    Input: Activity/Location/Date and Time/Duration table.
    We only care about the Midterm row (if present).
    """
    if not table_rows or len(table_rows) < 2:
        return None

    header = [_clean(c).lower() for c in table_rows[0]]
    # Expect: Activity, Location, Date and Time, Duration
    if "activity" not in header or "date and time" not in " ".join(header):
        return None

    # Find row whose first cell contains 'midterm'
    for row in table_rows[1:]:
        row = (row + ["", "", "", ""])[:4]
        activity, location, dt, duration = map(_clean, row)
        if "midterm" in activity.lower():
            return {
                "activity": activity,
                "location": location,
                "date_time": dt,
                "duration": duration
            }

    return None

def normalize_grade_scale_table(table_rows: list[list[str]]) -> dict[str, int]:
    """
    Input: grade scale table like:
      ["", "A+", "A", ...]
      ["Minimum % Required", "95 %", "90 %", ...]
    Output: {"A+":95, "A":90, ...}
    """
    if not table_rows or len(table_rows) < 2:
        return {}

    top = table_rows[0]
    bottom = table_rows[1]

    # letters start from index 1
    letters = [ _clean(x) for x in top[1:] ]
    vals = [ _clean(x) for x in bottom[1:] ]

    scale: dict[str, int] = {}
    for letter, v in zip(letters, vals):
        m = re.search(r"(\d{1,3})", v)
        if letter and m:
            scale[letter] = int(m.group(1))

    return scale
