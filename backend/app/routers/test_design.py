from __future__ import annotations

import asyncio
import json
from typing import Literal

from fastapi import APIRouter, Depends, Query, Response, UploadFile, status
from pydantic import ValidationError

from ..config import Settings
from ..deps import get_app_settings, get_gen, get_store
from ..errors import DomainError, Invalid
from ..models.test_design import (
    GenerateCasesRequest,
    GenerateScenariosRequest,
    GenerateScenariosResult,
    ImportBundle,
    ImportResult,
    Requirement,
    Scenario,
    ScenarioCreate,
    ScenarioDetail,
    ScenarioMerge,
    ScenarioStatus,
    ScenarioUpdate,
    TestCase,
    TestCaseUpdate,
    TestDesignSummary,
)
from ..services import test_design as svc
from ..services.generator import Generator
from ..storage import Store
from ..timeutil import utcnow

router = APIRouter(prefix="/test-design", tags=["test-design"])

MAX_IMPORT_BYTES = 5 * 1024 * 1024


class _TooLarge(DomainError):
    status_code = 413


def _write(store: Store, fn):
    return store.run(svc.TD_WRITE_DOCS, fn)


def _read(store: Store, fn):
    return store.read(svc.TD_DOCS, fn)


# ------------------------------------------------------------------ overview
@router.get("/summary", response_model=TestDesignSummary)
async def get_summary(store: Store = Depends(get_store)):
    return await _read(store, svc.summary)


@router.get("/requirements", response_model=list[Requirement])
async def list_requirements(store: Store = Depends(get_store)):
    return await _read(store, lambda d: d["requirements"])


# ----------------------------------------------------------------- scenarios
@router.get("/scenarios", response_model=list[Scenario])
async def list_scenarios(
    status_: ScenarioStatus | None = Query(default=None, alias="status"),
    requirement_id: str | None = Query(default=None, alias="requirementId"),
    store: Store = Depends(get_store),
):
    return await _read(store, lambda d: svc.list_scenarios(d, status_, requirement_id))


@router.post("/scenarios", response_model=Scenario, status_code=status.HTTP_201_CREATED)
async def create_scenario(body: ScenarioCreate, store: Store = Depends(get_store), settings: Settings = Depends(get_app_settings)):
    now = utcnow()
    return await _write(store, lambda d: svc.create_scenario(d, body, now, settings.actor_name))


@router.post("/generate", response_model=GenerateScenariosResult)
async def generate_scenarios(
    body: GenerateScenariosRequest,
    store: Store = Depends(get_store),
    generator: Generator = Depends(get_gen),
    settings: Settings = Depends(get_app_settings),
):
    """Generate scenarios for approved requirements' uncovered acceptance criteria."""
    plan, skipped = await _read(store, lambda d: svc.plan_generation(d, body.requirement_ids))
    gate = asyncio.Semaphore(settings.generation_concurrency)

    async def one(req: Requirement, todo: list[str]):
        async with gate:
            return req.id, await generator.scenarios(req, todo)

    generated = await asyncio.gather(*(one(r, t) for r, t in plan))
    now = utcnow()
    created = await _write(store, lambda d: svc.commit_generated(d, list(generated), now, settings.actor_name))
    return {"created": created, "skipped_requirements": skipped}


@router.post("/scenarios/merge", response_model=Scenario, status_code=status.HTTP_201_CREATED)
async def merge_scenarios(body: ScenarioMerge, store: Store = Depends(get_store), settings: Settings = Depends(get_app_settings)):
    now = utcnow()
    return await _write(store, lambda d: svc.merge_scenarios(d, body.scenario_ids, body.title, now, settings.actor_name))


@router.get("/scenarios/{scenario_id}", response_model=ScenarioDetail)
async def get_scenario(scenario_id: str, store: Store = Depends(get_store)):
    return await _read(store, lambda d: svc.scenario_detail(d, scenario_id))


@router.patch("/scenarios/{scenario_id}", response_model=Scenario)
async def update_scenario(scenario_id: str, body: ScenarioUpdate, store: Store = Depends(get_store), settings: Settings = Depends(get_app_settings)):
    now = utcnow()
    return await _write(store, lambda d: svc.update_scenario(d, scenario_id, body.title, now, settings.actor_name))


@router.post("/scenarios/{scenario_id}/approve", response_model=Scenario)
async def approve_scenario(scenario_id: str, store: Store = Depends(get_store), settings: Settings = Depends(get_app_settings)):
    now = utcnow()
    return await _write(store, lambda d: svc.approve_scenario(d, scenario_id, now, settings.actor_name))


@router.delete("/scenarios/{scenario_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_scenario(scenario_id: str, store: Store = Depends(get_store), settings: Settings = Depends(get_app_settings)):
    now = utcnow()
    await _write(store, lambda d: svc.delete_scenario(d, scenario_id, now, settings.actor_name))
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/scenarios/{scenario_id}/test-cases/generate", response_model=list[TestCase], status_code=status.HTTP_201_CREATED)
async def generate_cases(
    scenario_id: str,
    body: GenerateCasesRequest | None = None,
    store: Store = Depends(get_store),
    generator: Generator = Depends(get_gen),
    settings: Settings = Depends(get_app_settings),
):
    body = body or GenerateCasesRequest()
    scenario, req_title, kinds = await _read(store, lambda d: svc.plan_cases(d, scenario_id, body.count, body.replace))
    generated = await generator.test_cases(scenario["title"], req_title, kinds) if kinds else []
    now = utcnow()
    return await _write(store, lambda d: svc.commit_cases(d, scenario_id, generated, body.replace, now, settings.actor_name))


# ---------------------------------------------------------------- test cases
@router.get("/test-cases", response_model=list[TestCase])
async def list_cases(scenario_id: str | None = Query(default=None, alias="scenarioId"), store: Store = Depends(get_store)):
    return await _read(store, lambda d: svc.list_cases(d, scenario_id))


# NOTE: declared before /test-cases/{case_id} so "export" is not captured as an id.
@router.get("/test-cases/export")
async def export_cases(fmt: Literal["csv", "json"] = Query(default="csv", alias="format"), store: Store = Depends(get_store)):
    stamp = utcnow().strftime("%Y%m%d")
    if fmt == "json":
        cases = await _read(store, lambda d: svc.list_cases(d, None))
        body, media = json.dumps(cases, indent=2), "application/json"
    else:
        # BOM so Excel opens the UTF-8 file correctly.
        body, media = "\ufeff" + await _read(store, svc.cases_csv), "text/csv; charset=utf-8"
    return Response(body, media_type=media, headers={"Content-Disposition": f'attachment; filename="test-cases-{stamp}.{fmt}"'})


@router.get("/test-cases/{case_id}", response_model=TestCase)
async def get_case(case_id: str, store: Store = Depends(get_store)):
    return await _read(store, lambda d: svc.get_case(d, case_id))


@router.patch("/test-cases/{case_id}", response_model=TestCase)
async def update_case(case_id: str, body: TestCaseUpdate, store: Store = Depends(get_store), settings: Settings = Depends(get_app_settings)):
    now = utcnow()
    return await _write(store, lambda d: svc.update_case(d, case_id, body, now, settings.actor_name))


@router.post("/test-cases/{case_id}/approve", response_model=TestCase)
async def approve_case(case_id: str, store: Store = Depends(get_store), settings: Settings = Depends(get_app_settings)):
    now = utcnow()
    return await _write(store, lambda d: svc.approve_case(d, case_id, now, settings.actor_name))


@router.delete("/test-cases/{case_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_case(case_id: str, store: Store = Depends(get_store), settings: Settings = Depends(get_app_settings)):
    now = utcnow()
    await _write(store, lambda d: svc.delete_case(d, case_id, now, settings.actor_name))
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ------------------------------------------------------------- import/export
@router.get("/export")
async def export_bundle(store: Store = Depends(get_store)):
    now = utcnow()
    data = await _read(store, lambda d: svc.export_bundle(d, now))
    return Response(
        json.dumps(data, indent=2),
        media_type="application/json",
        headers={"Content-Disposition": f'attachment; filename="test-design-{now:%Y%m%d}.json"'},
    )


@router.post("/import", response_model=ImportResult)
async def import_bundle(
    file: UploadFile,
    mode: Literal["merge", "replace"] = Query(default="merge"),
    store: Store = Depends(get_store),
    settings: Settings = Depends(get_app_settings),
):
    raw = await file.read(MAX_IMPORT_BYTES + 1)
    if len(raw) > MAX_IMPORT_BYTES:
        raise _TooLarge("Import file exceeds the 5 MB limit")
    try:
        bundle = ImportBundle.model_validate_json(raw)
    except ValidationError as exc:
        problems = "; ".join(f"{'.'.join(map(str, e['loc'])) or 'file'}: {e['msg']}" for e in exc.errors()[:5])
        raise Invalid(f"Invalid import file — {problems}") from exc
    now = utcnow()
    return await _write(store, lambda d: svc.import_bundle(d, bundle, mode, now, settings.actor_name))
