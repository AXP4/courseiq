from datetime import date, timedelta
from uuid import uuid4
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

router = APIRouter(prefix="/courses", tags=["courses"])

# ---------- models ----------
class CourseCreate(BaseModel):
    semester: str = Field(..., examples=["Winter"])
    year: int = Field(..., examples=[2026])
    name: str | None = Field(default=None, examples=["ENSF 381"])

class CourseOut(BaseModel):
    id: str
    semester: str
    year: int
    name: str | None
    start_date: str
    end_date: str
    num_days: int

# ---------- simple in-memory store ----------
COURSES: dict[str, dict] = {}

def normalize_name(name: str | None) -> str:
    return (name or "").strip().lower()

def find_existing_course(semester: str, year: int, name: str | None) -> dict | None:
    target_sem = semester.strip().lower()
    target_name = normalize_name(name)

    for c in COURSES.values():
        if (
            c["semester"].strip().lower() == target_sem
            and c["year"] == year
            and normalize_name(c.get("name")) == target_name
        ):
            return c
    return None

# ---------- calendar logic (MVP ranges) ----------
def semester_date_range(semester: str, year: int) -> tuple[date, date]:
    s = semester.strip().lower()

    if s == "winter":
        start = date(year, 1, 1)
        end = date(year, 4, 30)
    elif s == "spring":
        start = date(year, 5, 1)
        end = date(year, 6, 30)
    elif s == "summer":
        start = date(year, 7, 1)
        end = date(year, 8, 31)
    elif s == "fall":
        start = date(year, 9, 1)
        end = date(year, 12, 31)
    else:
        raise ValueError("semester must be Winter, Spring, Summer, or Fall")

    return start, end

def to_course_out(course: dict) -> CourseOut:
    return CourseOut(
        id=course["id"],
        semester=course["semester"],
        year=course["year"],
        name=course.get("name"),
        start_date=course["start_date"],
        end_date=course["end_date"],
        num_days=course["num_days"],
    )

# ---------- routes ----------
@router.post("", response_model=CourseOut)
def create_course(payload: CourseCreate):
    # If same course already exists, return it (no duplicates)
    existing = find_existing_course(payload.semester, payload.year, payload.name)
    if existing:
        return to_course_out(existing)

    try:
        start, end = semester_date_range(payload.semester, payload.year)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    num_days = (end - start).days + 1
    course_id = str(uuid4())

    course = {
        "id": course_id,
        "semester": payload.semester,
        "year": payload.year,
        "name": payload.name,
        "start_date": start.isoformat(),
        "end_date": end.isoformat(),
        "num_days": num_days,
    }
    COURSES[course_id] = course
    return to_course_out(course)

@router.get("", response_model=list[CourseOut])
def list_courses():
    return [to_course_out(c) for c in COURSES.values()]

@router.get("/{course_id}", response_model=CourseOut)
def get_course(course_id: str):
    course = COURSES.get(course_id)
    if not course:
        raise HTTPException(status_code=404, detail="course not found")
    return to_course_out(course)
