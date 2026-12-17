from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.semester import router as semester_router
from app.courses import router as courses_router
from app.outlines import router as outlines_router

app = FastAPI(title="UofC Semester Project API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# API routes
app.include_router(semester_router)           # /semester/...
app.include_router(courses_router, prefix="/courses")   # /courses/...
app.include_router(outlines_router, prefix="/courses")  # /courses/{course_id}/outline/...

@app.get("/health")
def health():
    return {"status": "ok"}
