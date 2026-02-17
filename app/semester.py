from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field
from datetime import timedelta

from app.calendar_utils import semester_date_range

router = APIRouter(prefix="/semester", tags=["semester"])


class SemesterIn(BaseModel):
    semester: str = Field(..., examples=["Winter"])
    year: int = Field(..., examples=[2026])


@router.post("/range")
def get_semester_range(payload: SemesterIn):
    try:
        start, end, _ = semester_date_range(payload.semester, payload.year)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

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
