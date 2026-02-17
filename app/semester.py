from datetime import date, timedelta
from fastapi import APIRouter
from pydantic import BaseModel, Field
from fastapi import HTTPException

router = APIRouter(prefix="/semester", tags=["semester"])

class SemesterIn(BaseModel):
    semester: str = Field(..., examples=["Winter"])
    year: int = Field(..., examples=[2026])

def semester_date_range(semester: str, year: int) -> tuple[date, date]:
    s = semester.strip().lower()

    # Simple MVP ranges (you can refine later to exact UCalgary dates)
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

@router.post("/range")
def get_semester_range(payload: SemesterIn):
    try:
        start, end = semester_date_range(payload.semester, payload.year)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    # return all dates for now (fine for MVP)
    days = []
    cur = start
    while cur <= end:
        days.append(cur.isoformat())
        cur += timedelta(days=1)

    return {
        "semester": payload.semester,
        "year": payload.year,
        "start_date": start.isoformat(),
        "end_date": end.isoformat(),
        "days": days,
        "num_days": len(days),
    }
