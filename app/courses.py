from uuid import uuid4
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.calendar_utils import semester_date_range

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


# ---------- in-memory store ----------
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
    existing = find_existing_course(payload.semester, payload.year, payload.name)
    if existing:
        return to_course_out(existing)

    try:
        start, end, days = semester_date_range(payload.semester, payload.year)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    course_id = str(uuid4())

    course = {
        "id": course_id,
        "semester": payload.semester,
        "year": payload.year,
        "name": payload.name,
        "start_date": start.isoformat(),
        "end_date": end.isoformat(),
        "num_days": len(days),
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
