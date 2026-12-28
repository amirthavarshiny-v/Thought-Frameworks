from __future__ import annotations

from datetime import datetime
from typing import Annotated, Literal

from pydantic import Field, StringConstraints, field_validator, model_validator

from .base import ApiModel

RequirementStatus = Literal["Approved", "In Review", "Draft"]
ScenarioStatus = Literal["Review", "Approved"]
ScenarioSource = Literal["ai", "manual", "merged", "imported"]
CaseKind = Literal["positive", "negative", "boundary", "other"]
CaseStatus = Literal["Draft", "Approved"]
Priority = Literal["High", "Medium", "Low"]

Title = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
Step = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]
LongText = Annotated[str, StringConstraints(strip_whitespace=True, max_length=2000)]


# ---------------------------------------------------------------- entities
class Requirement(ApiModel):
    id: str
    title: str
    description: str
    status: RequirementStatus
    acceptance_criteria: list[str]


class Scenario(ApiModel):
    id: str
    title: str
    requirement_id: str
    status: ScenarioStatus
    source: ScenarioSource
    source_criteria: list[str] = []
    created_at: datetime
    updated_at: datetime


class TestCase(ApiModel):
    __test__ = False  # not a pytest class

    id: str
    title: str
    scenario_id: str
    kind: CaseKind
    steps: list[str]
    expected_result: str
    priority: Priority
    test_data: str
    status: CaseStatus
    created_at: datetime
    updated_at: datetime


class ScenarioDetail(Scenario):
    test_cases: list[TestCase]


# ----------------------------------------------------------------- summary
class ScenarioCounts(ApiModel):
    total: int
    approved: int
    awaiting_review: int


class CaseCounts(ApiModel):
    total: int
    approved: int


class TestDesignSummary(ApiModel):
    approved_requirements: int
    total_requirements: int
    scenarios: ScenarioCounts
    test_cases: CaseCounts
    scenario_approval_pct: int


# ---------------------------------------------------------------- requests
class ScenarioCreate(ApiModel):
    title: Title
    requirement_id: str


class ScenarioUpdate(ApiModel):
    title: Title


class ScenarioMerge(ApiModel):
    scenario_ids: Annotated[list[str], Field(min_length=2, max_length=50)]
    title: Title | None = None


class GenerateScenariosRequest(ApiModel):
    requirement_ids: list[str] | None = Field(default=None, max_length=50)


class GenerateScenariosResult(ApiModel):
    created: list[Scenario]
    skipped_requirements: list[str]


class GenerateCasesRequest(ApiModel):
    count: int = Field(default=3, ge=1, le=3)
    replace: bool = False


class TestCaseUpdate(ApiModel):
    __test__ = False

    title: Title | None = None
    steps: Annotated[list[Step], Field(min_length=1, max_length=30)] | None = None
    expected_result: LongText | None = None
    priority: Priority | None = None
    test_data: LongText | None = None

    @model_validator(mode="after")
    def at_least_one_field(self) -> "TestCaseUpdate":
        if not self.model_fields_set:
            raise ValueError("Provide at least one field to update")
        return self


# ------------------------------------------------- AI/template output + I/O
class GeneratedScenario(ApiModel):
    """Shape every generator must return. Validating LLM output against this
    model is how malformed AI responses get rejected."""

    title: Title
    source_criterion: str | None = None


class GeneratedTestCase(ApiModel):
    title: Title
    kind: CaseKind
    steps: Annotated[list[Step], Field(min_length=1, max_length=30)]
    expected_result: LongText
    priority: Priority
    test_data: LongText = ""


class ImportScenario(ApiModel):
    id: str
    title: Title
    requirement_id: str
    status: ScenarioStatus = "Review"
    source_criteria: list[str] = []


class ImportTestCase(ApiModel):
    __test__ = False

    title: Title
    scenario_id: str
    kind: CaseKind = "other"
    steps: Annotated[list[Step], Field(min_length=1, max_length=30)]
    expected_result: LongText = ""
    priority: Priority = "Medium"
    test_data: LongText = ""
    status: CaseStatus = "Draft"


class ImportBundle(ApiModel):
    version: Literal[1] = 1
    scenarios: Annotated[list[ImportScenario], Field(max_length=5000)] = []
    test_cases: Annotated[list[ImportTestCase], Field(max_length=20000)] = []

    @field_validator("scenarios")
    @classmethod
    def unique_scenario_ids(cls, v: list[ImportScenario]) -> list[ImportScenario]:
        ids = [s.id for s in v]
        if len(ids) != len(set(ids)):
            raise ValueError("Duplicate scenario ids in import file")
        return v


class ImportResult(ApiModel):
    scenarios_imported: int
    test_cases_imported: int
    mode: Literal["merge", "replace"]
