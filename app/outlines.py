import os
from uuid import uuid4
from fastapi import APIRouter, UploadFile, File, HTTPException
from app.courses import COURSES
from app.pdf_text import extract_text_from_pdf
from app.ucalgary_outline_parser import parse_ucalgary_outline
from app.pdf_tables import extract_tables_from_pdf
from app.table_normalizer import (
    normalize_assessment_table,
    normalize_grade_scale_table,
    normalize_midterm_activity_table,
)





router = APIRouter(prefix="/courses", tags=["outlines"])

UPLOAD_DIR = "uploads"
os.makedirs(UPLOAD_DIR, exist_ok=True)

@router.post("/{course_id}/outline/upload")
async def upload_outline(course_id: str, file: UploadFile = File(...)):
    course = COURSES.get(course_id)

    if not course:
        raise HTTPException(status_code=404, detail="course not found")

    if not file.filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF files allowed")

    # Ensure outlines list exists
    if "outlines" not in course:
        course["outlines"] = []

    # If outline already exists, delete old file and replace it
    if len(course["outlines"]) > 0:
        old_outline = course["outlines"][-1]
        old_path = old_outline.get("path")
        if old_path and os.path.exists(old_path):
            os.remove(old_path)
        course["outlines"].clear()

    unique_name = f"{uuid4()}_{file.filename}"
    file_path = os.path.join(UPLOAD_DIR, unique_name)

    with open(file_path, "wb") as f:
        content = await file.read()
        f.write(content)

    course["outlines"].append({
        "original_filename": file.filename,
        "stored_filename": unique_name,
        "path": file_path
    })

    return {
        "message": "File uploaded successfully",
        "course_id": course_id,
        "filename": file.filename,
        "stored_as": unique_name,
    }

@router.get("/{course_id}/outlines")
def list_outlines(course_id: str):
    course = COURSES.get(course_id)
    if not course:
        raise HTTPException(status_code=404, detail="course not found")

    return course.get("outlines", [])

@router.get("/{course_id}/outline/text")
def get_outline_text(course_id: str, max_pages: int = 2):
    course = COURSES.get(course_id)
    if not course:
        raise HTTPException(status_code=404, detail="course not found")

    outlines = course.get("outlines", [])
    if not outlines:
        raise HTTPException(status_code=404, detail="no outline uploaded for this course")

    file_path = outlines[-1]["path"]
    text = extract_text_from_pdf(file_path, max_pages=max_pages)

    # return a preview so swagger doesn’t lag
    preview = text[:3000]

    return {
        "course_id": course_id,
        "max_pages": max_pages,
        "chars_extracted": len(text),
        "preview": preview
    }

@router.get("/{course_id}/outline/deliverables")
def get_outline_deliverables(course_id: str):
    course = COURSES.get(course_id)
    if not course:
        raise HTTPException(status_code=404, detail="course not found")

    outlines = course.get("outlines", [])
    if not outlines:
        raise HTTPException(status_code=404, detail="no outline uploaded")

    file_path = outlines[-1]["path"]
    text = extract_text_from_pdf(file_path)

    result = parse_ucalgary_outline(text)
    return {"course_id": course_id, **result}

@router.get("/{course_id}/outline/tables")
def get_outline_tables(course_id: str, max_pages: int = 10):
    course = COURSES.get(course_id)
    if not course:
        raise HTTPException(status_code=404, detail="course not found")

    outlines = course.get("outlines", [])
    if not outlines:
        raise HTTPException(status_code=404, detail="no outline uploaded")

    file_path = outlines[-1]["path"]
    tables = extract_tables_from_pdf(file_path, max_pages=max_pages)

    return {
        "course_id": course_id,
        "tables_found": len(tables),
        "tables": tables
    }

@router.get("/{course_id}/outline/summary")
def get_outline_summary(course_id: str, max_pages: int = 10):
    course = COURSES.get(course_id)
    if not course:
        raise HTTPException(status_code=404, detail="course not found")

    outlines = course.get("outlines", [])
    if not outlines:
        raise HTTPException(status_code=404, detail="no outline uploaded")

    file_path = outlines[-1]["path"]
    tables = extract_tables_from_pdf(file_path, max_pages=max_pages)

    assessment_items = []
    grade_scale = {}
    midterm_info = None

    for t in tables:
        rows = t["rows"]
        # Try assessment table
        if rows and rows[0] == ["Component", "Weight", "Due Date", "Modality", "Location"]:
            assessment_items = normalize_assessment_table(rows)

        # Try grade scale table (top row has A+, A, A-...)
        if rows and len(rows) >= 2 and "A+" in rows[0]:
            grade_scale = normalize_grade_scale_table(rows)

        # Try midterm activity table
        if rows and rows[0] == ["Activity", "Location", "Date and Time", "Duration"]:
            midterm_info = normalize_midterm_activity_table(rows)

    summary = {
        "course_id": course_id,
        "assessment_items": assessment_items,
        "grade_scale": grade_scale,
        "midterm_info": midterm_info,
    }

    # OPTIONAL: store this on the course so UI can show it without re-parsing
    course["outline_summary"] = summary

    return summary




