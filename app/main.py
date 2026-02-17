from fastapi import FastAPI
from app.semester import router as semester_router
from app.courses import router as courses_router
from app.outlines import router as outlines_router

app = FastAPI()

@app.get("/")
def root():
    return {"message": "Schedule Builder API is running"}

app.include_router(semester_router)
app.include_router(courses_router)
app.include_router(outlines_router)