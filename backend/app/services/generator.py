"""Scenario / test-case generation.

`Generator` is the seam for an LLM: implement the two async methods, return the
Pydantic models below, and register it in `get_generator`. Anything an LLM
returns should be parsed with `GeneratedScenario.model_validate_json(...)` so
malformed output is rejected before it reaches storage.

The bundled `TemplateGenerator` is deterministic and offline: it turns each
uncovered acceptance criterion into a scenario and builds positive / negative /
boundary test cases from fixed templates. It does NOT call any AI service.
"""
from __future__ import annotations

from typing import Protocol

from ..config import Settings
from ..models.test_design import (
    CaseKind,
    GeneratedScenario,
    GeneratedTestCase,
    Requirement,
)

KIND_ORDER: list[CaseKind] = ["positive", "negative", "boundary"]

_KIND_LABEL = {"positive": "positive path", "negative": "negative path", "boundary": "boundary values"}


class Generator(Protocol):
    async def scenarios(self, requirement: Requirement, criteria: list[str]) -> list[GeneratedScenario]: ...

    async def test_cases(
        self, scenario_title: str, requirement_title: str | None, kinds: list[CaseKind]
    ) -> list[GeneratedTestCase]: ...


class TemplateGenerator:
    async def scenarios(self, requirement: Requirement, criteria: list[str]) -> list[GeneratedScenario]:
        return [GeneratedScenario(title=c.strip().rstrip("."), source_criterion=c) for c in criteria]

    async def test_cases(
        self, scenario_title: str, requirement_title: str | None, kinds: list[CaseKind]
    ) -> list[GeneratedTestCase]:
        return [self.build_case(scenario_title, requirement_title, k) for k in kinds]

    # Sync core so seeding (which runs synchronously) can reuse the templates.
    @staticmethod
    def build_case(scenario_title: str, requirement_title: str | None, kind: CaseKind) -> GeneratedTestCase:
        area = requirement_title or "the feature"
        label = _KIND_LABEL.get(kind, "")
        title = f"{scenario_title} – {label}".strip(" –")
        if kind == "negative":
            return GeneratedTestCase(
                title=title,
                kind=kind,
                steps=[
                    f"Open {area} as a user.",
                    f"Attempt “{scenario_title}” with invalid, missing or unauthorised input.",
                    "Submit the action.",
                ],
                expected_result="The system rejects the request, shows a clear error and leaves data unchanged.",
                priority="High",
                test_data="Invalid, empty and malformed values",
            )
        if kind == "boundary":
            return GeneratedTestCase(
                title=title,
                kind=kind,
                steps=[
                    f"Open {area} as a user.",
                    "Prepare inputs at the minimum and maximum allowed limits.",
                    f"Run “{scenario_title}” at each limit and just beyond it.",
                ],
                expected_result="Values inside the limits are accepted; values outside are rejected with a message.",
                priority="Medium",
                test_data="Min, max, min−1 and max+1 values",
            )
        return GeneratedTestCase(
            title=title,
            kind="positive" if kind == "positive" else "other",
            steps=[
                f"Open {area} as an authorised user.",
                f"Perform “{scenario_title}” with valid input.",
                "Submit the action.",
            ],
            expected_result="The action completes successfully and the user sees a confirmation.",
            priority="High",
            test_data="Valid sample data",
        )


def get_generator(settings: Settings) -> Generator:
    return TemplateGenerator()
