from pathlib import Path
from uuid import uuid4

from fastapi import APIRouter, UploadFile, File, HTTPException
from pydantic import BaseModel

from app.pdf_text import extract_text_from_pdf
from app.pdf_tables import extract_tables_from_pdf
from app.table_normalizer import (
    normalize_assessment_table,
    normalize_midterm_activity_table,
    normalize_grade_scale_table,
)
from app.outline_sections import build_outline_sections

router = APIRouter(tags=["outlines"])

# course_id -> {"id": outline_id, "file_path": "..."}
COURSE_OUTLINES: dict[str, dict] = {}

UPLOAD_DIR = Path("uploads")
UPLOAD_DIR.mkdir(exist_ok=True)


class OutlineOut(BaseModel):
    id: str
    course_id: str
    filename: str
    file_path: str


def _get_outline(course_id: str) -> dict:
    outline = COURSE_OUTLINES.get(course_id)
    if not outline:
        raise HTTPException(status_code=404, detail="Outline not found. Upload one first.")
    return outline


@router.post("/{course_id}/outline/upload", response_model=OutlineOut)
async def upload_outline(course_id: str, file: UploadFile = File(...)):
    if not file.filename or not file.filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Please upload a PDF file.")

    outline_id = str(uuid4())
    out_path = UPLOAD_DIR / f"{course_id}_{outline_id}.pdf"

    data = await file.read()
    out_path.write_bytes(data)

    COURSE_OUTLINES[course_id] = {
        "id": outline_id,
        "course_id": course_id,
        "filename": file.filename,
        "file_path": str(out_path),
    }

    return OutlineOut(**COURSE_OUTLINES[course_id])


@router.get("/{course_id}/outlines", response_model=list[OutlineOut])
def list_outlines(course_id: str):
    outline = COURSE_OUTLINES.get(course_id)
    if not outline:
        return []
    return [OutlineOut(**outline)]


@router.get("/{course_id}/outline/text")
def get_outline_text(course_id: str):
    outline = _get_outline(course_id)
    text = extract_text_from_pdf(outline["file_path"])
    return {"course_id": course_id, "text": text}


@router.get("/{course_id}/outline/tables")
def get_outline_tables(course_id: str):
    outline = _get_outline(course_id)
    tables = extract_tables_from_pdf(outline["file_path"])
    return {"course_id": course_id, "tables": tables}


@router.get("/{course_id}/outline/summary")
def get_outline_summary(course_id: str):
    outline = _get_outline(course_id)
    tables = extract_tables_from_pdf(outline["file_path"])

    assessment = None
    midterm_activity = None
    grade_scale = None

    for t in tables:
        rows = t.get("rows") or []
        if not rows:
            continue

        header = [str(x).strip() for x in rows[0]]

        if header == ["Component", "Weight", "Due Date", "Modality", "Location"]:
            assessment = normalize_assessment_table(rows)
        elif header == ["Activity", "Weight", "Duration", "Scope", "Mode", "Location"]:
            midterm_activity = normalize_midterm_activity_table(rows)
        elif header == ["Letter Grade", "Percent"]:
            grade_scale = normalize_grade_scale_table(rows)

    return {
        "course_id": course_id,
        "assessment_table": assessment,
        "midterm_activity_table": midterm_activity,
        "grade_scale_table": grade_scale,
    }


@router.get("/{course_id}/outline/structured")
def get_structured_outline(course_id: str):
    outline = _get_outline(course_id)
    structured = build_outline_sections(outline["file_path"])
    return {"course_id": course_id, "structured": structured}
