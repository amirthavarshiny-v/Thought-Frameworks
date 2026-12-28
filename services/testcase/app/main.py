import os
import json
from datetime import datetime, timezone
from typing import Any

from fastapi import FastAPI, UploadFile, File, Form, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from app.services.testrail_service import testrail_service
from app.database.mongodb import test_cases_collection
from app.models.scenario_input import ScenarioInput
from app.services.test_case_generator import TestCaseGenerator
from app.services.document_reader import read_document


app = FastAPI(
    title="Test Case Generation Agent",
    description="AI-powered detailed test case generation with optional TestRail integration",
    version="1.1.0",
)

# Allow both localhost and 127.0.0.1 development origins. Vite normally proxies
# /api requests, but this also supports direct local API access.
allowed_origins = [
    item.strip()
    for item in os.getenv(
        "FRONTEND_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173",
    ).split(",")
    if item.strip()
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_origin_regex=r"https?://(localhost|127\.0\.0\.1)(:\d+)?",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

generator = TestCaseGenerator()

SUPPORTED_EXTENSIONS = (
    ".docx", ".xlsx", ".xls", ".pdf", ".txt", ".csv", ".pptx",
    ".png", ".jpg", ".jpeg", ".tif", ".tiff", ".bmp",
)


class TestCaseReviewRequest(BaseModel):
    status: str
    reviewed_by: str = Field(min_length=1, max_length=120)
    comment: str = Field(default="", max_length=2000)


class TestRailPushRequest(BaseModel):
    project_id: int
    section_id: int
    suite_id: int | None = None
    test_cases: list[dict[str, Any]] = Field(min_length=1)


def _save_cases(result):
    documents = [
        case.model_dump() if hasattr(case, "model_dump") else case
        for case in result
    ]
    try:
        test_cases_collection.insert_many(documents)
    except Exception as error:
        raise HTTPException(
            status_code=503,
            detail=f"Test cases were generated but could not be saved to history. Check MongoDB: {error}",
        )


async def _read_upload(file: UploadFile):
    filename = file.filename or ""
    if not filename.lower().endswith(SUPPORTED_EXTENSIONS):
        raise HTTPException(status_code=400, detail="Unsupported file format.")
    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    if len(content) > 10 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="File size must not exceed 10 MB.")
    return filename, content


@app.get("/")
async def home():
    return {"message": "Test Case Agent is running!", "status": "success"}


@app.get("/health")
async def health():
    return {
        "status": "ok",
        "testrail_configured": testrail_service.is_configured,
    }


@app.post("/extract-document")
async def extract_document_endpoint(file: UploadFile = File(...)):
    try:
        filename, content = await _read_upload(file)
        extracted_text = read_document(filename, content)
        if not extracted_text.strip():
            raise HTTPException(status_code=422, detail="No readable content found in the document.")
        return {"status": "success", "filename": filename, "extracted_text": extracted_text}
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error))
    except HTTPException:
        raise
    except Exception as error:
        raise HTTPException(status_code=422, detail=f"Could not read document: {error}")
    finally:
        await file.close()


@app.post("/generate-test-cases-from-file")
async def generate_test_cases_from_file(
    file: UploadFile = File(...),
    scenario_id: str | None = Form(default=None),
    requirement_id: str | None = Form(default=None),
    acceptance_criteria_id: str = Form(default="[]"),
    priority: str | None = Form(default=None),
):
    try:
        filename, content = await _read_upload(file)
        extracted_text = read_document(filename, content)
        if not extracted_text.strip():
            raise HTTPException(status_code=422, detail="No readable content found in the document.")
        try:
            criteria = json.loads(acceptance_criteria_id or "[]")
            if not isinstance(criteria, list):
                raise ValueError("Acceptance criteria must be a JSON array.")
            criteria = [str(item).strip() for item in criteria if str(item).strip()]
        except (json.JSONDecodeError, ValueError) as error:
            raise HTTPException(status_code=400, detail=f"Invalid acceptance criteria: {error}")
        scenario = ScenarioInput(
            scenario_id=scenario_id or None,
            scenario=extracted_text,
            requirement_id=requirement_id or None,
            acceptance_criteria_id=criteria,
            priority=priority or None,
        )
        result = generator.generate(scenario)
        if result:
            _save_cases(result)
        return result
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error))
    except HTTPException:
        raise
    except Exception as error:
        raise HTTPException(status_code=500, detail=f"Document test case generation failed: {error}")
    finally:
        await file.close()


@app.post("/generate-test-cases")
async def generate_test_cases(scenario: ScenarioInput):
    try:
        result = generator.generate(scenario)
        if result:
            _save_cases(result)
        return result
    except HTTPException:
        raise
    except Exception as error:
        raise HTTPException(status_code=500, detail=f"Test case generation failed: {error}")


@app.get("/test-cases")
def get_test_cases():
    try:
        return list(test_cases_collection.find({}, {"_id": 0}).sort("_id", -1))
    except Exception as error:
        raise HTTPException(status_code=503, detail=f"Could not retrieve history. Check MongoDB: {error}")


@app.patch("/test-cases/{test_case_id}/review")
def review_test_case(test_case_id: str, request: TestCaseReviewRequest):
    decision = request.status.strip().title()
    if decision not in {"Approved", "Rejected"}:
        raise HTTPException(status_code=400, detail="Review status must be Approved or Rejected.")
    if decision == "Rejected" and not request.comment.strip():
        raise HTTPException(status_code=400, detail="A rejection reason is required.")

    try:
        result = test_cases_collection.update_one(
            {"test_case_id": test_case_id},
            {"$set": {
                "review_status": decision,
                "reviewed_by": request.reviewed_by.strip(),
                "review_comment": request.comment.strip(),
                "reviewed_at": datetime.now(timezone.utc).isoformat(),
            }},
        )
        if result.matched_count == 0:
            raise HTTPException(status_code=404, detail="Saved test case was not found.")
        saved = test_cases_collection.find_one({"test_case_id": test_case_id}, {"_id": 0})
        return saved
    except HTTPException:
        raise
    except Exception as error:
        raise HTTPException(status_code=503, detail=f"Could not save test case review: {error}")


# TestRail endpoints are deliberately lazy: missing/bad TestRail credentials
# must never stop the core test-case generator or history API from starting.
@app.get("/testrail/status")
def testrail_status():
    return testrail_service.status()


@app.get("/testrail/test-connection")
def test_testrail_connection():
    try:
        return testrail_service.test_connection()
    except Exception as error:
        raise HTTPException(status_code=502, detail=str(error))


@app.get("/testrail/projects")
def get_testrail_projects():
    try:
        return testrail_service.get_projects()
    except Exception as error:
        raise HTTPException(status_code=502, detail=str(error))


@app.get("/testrail/projects/{project_id}/suites")
def get_testrail_suites(project_id: int):
    try:
        return testrail_service.get_suites(project_id)
    except Exception as error:
        raise HTTPException(status_code=502, detail=str(error))


@app.get("/testrail/projects/{project_id}/sections")
def get_testrail_sections(project_id: int, suite_id: int | None = Query(default=None)):
    try:
        return testrail_service.get_sections(project_id, suite_id)
    except Exception as error:
        raise HTTPException(status_code=502, detail=str(error))


@app.get("/testrail/projects/{project_id}/sections/{section_id}/cases")
def get_testrail_section_cases(project_id: int, section_id: int, suite_id: int | None = Query(default=None)):
    try:
        return testrail_service.get_cases(project_id, section_id, suite_id)
    except Exception as error:
        raise HTTPException(status_code=502, detail=str(error))


@app.post("/testrail/push")
def push_test_cases_to_testrail(request: TestRailPushRequest):
    try:
        return testrail_service.push_test_cases(
            request.project_id,
            request.section_id,
            request.test_cases,
            request.suite_id,
        )
    except Exception as error:
        raise HTTPException(status_code=502, detail=str(error))
