"""Test Design & Review business logic.

Every function here is synchronous and runs inside a `Store.run` transaction,
so reads and writes are atomic and the id counters can't race.
"""
from __future__ import annotations

import csv
import io
import re
from datetime import datetime

from ..errors import Conflict, Invalid, NotFound
from ..models.test_design import (
    GeneratedScenario,
    GeneratedTestCase,
    ImportBundle,
    Requirement,
    ScenarioCreate,
    TestCaseUpdate,
)
from ..timeutil import iso
from .generator import KIND_ORDER
from .records import add_audit

TD_DOCS = ["requirements", "scenarios", "test_cases"]
TD_WRITE_DOCS = [*TD_DOCS, "audit_logs"]


# ------------------------------------------------------------------ helpers
def next_id(items: list[dict], prefix: str) -> str:
    top = 0
    for item in items:
        m = re.fullmatch(rf"{prefix}-(\d+)", item["id"])
        if m:
            top = max(top, int(m.group(1)))
    return f"{prefix}-{top + 1:03d}"


def _find(items: list[dict], item_id: str, label: str) -> dict:
    found = next((i for i in items if i["id"] == item_id), None)
    if found is None:
        raise NotFound(f"{label} {item_id} not found")
    return found


def _requirement(docs: dict, req_id: str) -> dict:
    return _find(docs["requirements"], req_id, "Requirement")


def new_scenario(docs: dict, *, title: str, requirement_id: str, source: str, status: str,
                 source_criteria: list[str], now: datetime) -> dict:
    scenario = {
        "id": next_id(docs["scenarios"], "TS"),
        "title": title,
        "requirementId": requirement_id,
        "status": status,
        "source": source,
        "sourceCriteria": list(source_criteria),
        "createdAt": iso(now),
        "updatedAt": iso(now),
    }
    docs["scenarios"].append(scenario)
    return scenario


def new_case(docs: dict, *, scenario_id: str, data: GeneratedTestCase | dict, status: str, now: datetime) -> dict:
    d = data.model_dump() if isinstance(data, GeneratedTestCase) else data
    case = {
        "id": next_id(docs["test_cases"], "TC"),
        "title": d["title"],
        "scenarioId": scenario_id,
        "kind": d["kind"],
        "steps": list(d["steps"]),
        "expectedResult": d["expected_result"],
        "priority": d["priority"],
        "testData": d.get("test_data", ""),
        "status": status,
        "createdAt": iso(now),
        "updatedAt": iso(now),
    }
    docs["test_cases"].append(case)
    return case


# ------------------------------------------------------------------ summary
def summary(docs: dict) -> dict:
    scenarios = docs["scenarios"]
    cases = docs["test_cases"]
    approved = sum(1 for s in scenarios if s["status"] == "Approved")
    return {
        "approvedRequirements": sum(1 for r in docs["requirements"] if r["status"] == "Approved"),
        "totalRequirements": len(docs["requirements"]),
        "scenarios": {
            "total": len(scenarios),
            "approved": approved,
            "awaitingReview": sum(1 for s in scenarios if s["status"] == "Review"),
        },
        "testCases": {"total": len(cases), "approved": sum(1 for c in cases if c["status"] == "Approved")},
        "scenarioApprovalPct": round(100 * approved / len(scenarios)) if scenarios else 0,
    }


# ---------------------------------------------------------------- scenarios
def list_scenarios(docs: dict, status: str | None, requirement_id: str | None) -> list[dict]:
    items = docs["scenarios"]
    if status:
        items = [s for s in items if s["status"] == status]
    if requirement_id:
        items = [s for s in items if s["requirementId"] == requirement_id]
    return sorted(items, key=lambda s: s["id"])


def scenario_detail(docs: dict, scenario_id: str) -> dict:
    scenario = _find(docs["scenarios"], scenario_id, "Scenario")
    cases = sorted((c for c in docs["test_cases"] if c["scenarioId"] == scenario_id), key=lambda c: c["id"])
    return {**scenario, "testCases": cases}


def covered_criteria(docs: dict, requirement_id: str) -> set[str]:
    return {
        c
        for s in docs["scenarios"]
        if s["requirementId"] == requirement_id
        for c in s.get("sourceCriteria", [])
    }


def plan_generation(docs: dict, requirement_ids: list[str] | None) -> tuple[list[tuple[Requirement, list[str]]], list[str]]:
    """Decide which approved requirements still have uncovered acceptance criteria."""
    if requirement_ids is None:
        targets = [r for r in docs["requirements"] if r["status"] == "Approved"]
    else:
        targets = []
        for rid in dict.fromkeys(requirement_ids):
            req = _requirement(docs, rid)
            if req["status"] != "Approved":
                raise Conflict(f"Requirement {rid} is {req['status']}; only approved requirements can generate scenarios")
            targets.append(req)
    plan, skipped = [], []
    for req in targets:
        done = covered_criteria(docs, req["id"])
        todo = [c for c in req["acceptanceCriteria"] if c not in done]
        if todo:
            plan.append((Requirement.model_validate(req), todo))
        else:
            skipped.append(req["id"])
    return plan, skipped


def commit_generated(docs: dict, generated: list[tuple[str, list[GeneratedScenario]]], now: datetime, actor: str) -> list[dict]:
    created: list[dict] = []
    for req_id, items in generated:
        _requirement(docs, req_id)
        done = covered_criteria(docs, req_id)  # re-check: another request may have won the race
        for g in items:
            if g.source_criterion and g.source_criterion in done:
                continue
            created.append(new_scenario(docs, title=g.title, requirement_id=req_id, source="ai", status="Review",
                                        source_criteria=[g.source_criterion] if g.source_criterion else [], now=now))
            if g.source_criterion:
                done.add(g.source_criterion)
    if created:
        add_audit(docs, user=actor, action="Scenarios Generated",
                  details=f"Generated {len(created)} scenario(s): " + ", ".join(s["id"] for s in created), now=now)
    return created


def create_scenario(docs: dict, payload: ScenarioCreate, now: datetime, actor: str) -> dict:
    _requirement(docs, payload.requirement_id)
    s = new_scenario(docs, title=payload.title, requirement_id=payload.requirement_id, source="manual",
                     status="Review", source_criteria=[], now=now)
    add_audit(docs, user=actor, action="Scenario Created", details=f"Created {s['id']}: {s['title']}", now=now)
    return s


def update_scenario(docs: dict, scenario_id: str, title: str, now: datetime, actor: str) -> dict:
    s = _find(docs["scenarios"], scenario_id, "Scenario")
    if title != s["title"]:
        s["title"] = title
        s["status"] = "Review"  # an edit re-opens human review
        s["updatedAt"] = iso(now)
        add_audit(docs, user=actor, action="Scenario Edited", details=f"Edited {s['id']}: {title}", now=now)
    return s


def approve_scenario(docs: dict, scenario_id: str, now: datetime, actor: str) -> dict:
    s = _find(docs["scenarios"], scenario_id, "Scenario")
    if s["status"] != "Approved":
        s["status"] = "Approved"
        s["updatedAt"] = iso(now)
        add_audit(docs, user=actor, action="Scenario Approved", details=f"Approved {s['id']}: {s['title']}", now=now)
    return s


def delete_scenario(docs: dict, scenario_id: str, now: datetime, actor: str) -> None:
    s = _find(docs["scenarios"], scenario_id, "Scenario")
    docs["scenarios"].remove(s)
    removed = [c for c in docs["test_cases"] if c["scenarioId"] == scenario_id]
    docs["test_cases"][:] = [c for c in docs["test_cases"] if c["scenarioId"] != scenario_id]
    add_audit(docs, user=actor, action="Scenario Removed",
              details=f"Removed {s['id']} and {len(removed)} test case(s)", now=now)


def merge_scenarios(docs: dict, ids: list[str], title: str | None, now: datetime, actor: str) -> dict:
    unique = list(dict.fromkeys(ids))
    if len(unique) < 2:
        raise Invalid("Select at least two different scenarios to merge")
    parts = [_find(docs["scenarios"], i, "Scenario") for i in unique]
    if len({p["requirementId"] for p in parts}) != 1:
        raise Conflict("Only scenarios that cover the same requirement can be merged")
    merged = new_scenario(
        docs,
        title=title or " + ".join(p["title"] for p in parts)[:200],
        requirement_id=parts[0]["requirementId"],
        source="merged",
        status="Review",
        source_criteria=[c for p in parts for c in p.get("sourceCriteria", [])],
        now=now,
    )
    for c in docs["test_cases"]:
        if c["scenarioId"] in unique:
            c["scenarioId"] = merged["id"]
            c["updatedAt"] = iso(now)
    docs["scenarios"][:] = [s for s in docs["scenarios"] if s["id"] not in unique]
    add_audit(docs, user=actor, action="Scenarios Merged",
              details=f"Merged {', '.join(unique)} into {merged['id']}", now=now)
    return merged


# --------------------------------------------------------------- test cases
def plan_cases(docs: dict, scenario_id: str, count: int, replace: bool) -> tuple[dict, str | None, list]:
    s = _find(docs["scenarios"], scenario_id, "Scenario")
    req = next((r for r in docs["requirements"] if r["id"] == s["requirementId"]), None)
    existing = {c["kind"] for c in docs["test_cases"] if c["scenarioId"] == scenario_id}
    if replace:
        kinds = KIND_ORDER[:count]
    else:
        kinds = [k for k in KIND_ORDER if k not in existing][:count]
    return s, (req["title"] if req else None), kinds


def commit_cases(docs: dict, scenario_id: str, generated: list[GeneratedTestCase], replace: bool,
                 now: datetime, actor: str) -> list[dict]:
    s = _find(docs["scenarios"], scenario_id, "Scenario")
    if replace:
        docs["test_cases"][:] = [c for c in docs["test_cases"] if c["scenarioId"] != scenario_id]
    created = [new_case(docs, scenario_id=scenario_id, data=g, status="Draft", now=now) for g in generated]
    if created:
        add_audit(docs, user=actor, action="Test Cases Generated",
                  details=f"Generated {len(created)} test case(s) for {s['id']}", now=now)
    return created


def list_cases(docs: dict, scenario_id: str | None) -> list[dict]:
    items = docs["test_cases"]
    if scenario_id:
        items = [c for c in items if c["scenarioId"] == scenario_id]
    return sorted(items, key=lambda c: c["id"])


def get_case(docs: dict, case_id: str) -> dict:
    return _find(docs["test_cases"], case_id, "Test case")


def update_case(docs: dict, case_id: str, payload: TestCaseUpdate, now: datetime, actor: str) -> dict:
    c = _find(docs["test_cases"], case_id, "Test case")
    changes = payload.model_dump(exclude_unset=True)
    mapping = {"expected_result": "expectedResult", "test_data": "testData"}
    for key, value in changes.items():
        if value is None:
            raise Invalid(f"{key} cannot be null")
        c[mapping.get(key, key)] = value
    c["status"] = "Draft"  # an edit needs re-approval
    c["updatedAt"] = iso(now)
    add_audit(docs, user=actor, action="Test Case Edited", details=f"Edited {c['id']}: {c['title']}", now=now)
    return c


def approve_case(docs: dict, case_id: str, now: datetime, actor: str) -> dict:
    c = _find(docs["test_cases"], case_id, "Test case")
    if c["status"] != "Approved":
        c["status"] = "Approved"
        c["updatedAt"] = iso(now)
        add_audit(docs, user=actor, action="Test Case Approved", details=f"Approved {c['id']}: {c['title']}", now=now)
    return c


def delete_case(docs: dict, case_id: str, now: datetime, actor: str) -> None:
    c = _find(docs["test_cases"], case_id, "Test case")
    docs["test_cases"].remove(c)
    add_audit(docs, user=actor, action="Test Case Removed", details=f"Removed {c['id']}: {c['title']}", now=now)


# ------------------------------------------------------------ import/export
def export_bundle(docs: dict, now: datetime) -> dict:
    return {
        "version": 1,
        "exportedAt": iso(now),
        "scenarios": [
            {k: s[k] for k in ("id", "title", "requirementId", "status", "sourceCriteria")}
            for s in sorted(docs["scenarios"], key=lambda s: s["id"])
        ],
        "testCases": [
            {k: c[k] for k in ("title", "scenarioId", "kind", "steps", "expectedResult", "priority", "testData", "status")}
            for c in sorted(docs["test_cases"], key=lambda c: c["id"])
        ],
    }


_FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r")


def _csv_cell(value: str) -> str:
    # Neutralise spreadsheet formula injection ("=HYPERLINK(...)" etc.).
    return "'" + value if value.startswith(_FORMULA_PREFIXES) else value


def cases_csv(docs: dict) -> str:
    scenarios = {s["id"]: s for s in docs["scenarios"]}
    out = io.StringIO()
    w = csv.writer(out)
    w.writerow(["Test case ID", "Title", "Scenario ID", "Requirement ID", "Type", "Priority", "Status",
                "Steps", "Expected result", "Test data"])
    for c in sorted(docs["test_cases"], key=lambda c: c["id"]):
        steps = "\n".join(f"{i}. {s}" for i, s in enumerate(c["steps"], 1))
        row = [c["id"], c["title"], c["scenarioId"], scenarios.get(c["scenarioId"], {}).get("requirementId", ""),
               c["kind"], c["priority"], c["status"], steps, c["expectedResult"], c["testData"]]
        w.writerow([_csv_cell(str(v)) for v in row])
    return out.getvalue()


def import_bundle(docs: dict, bundle: ImportBundle, mode: str, now: datetime, actor: str) -> dict:
    known_reqs = {r["id"] for r in docs["requirements"]}
    for s in bundle.scenarios:
        if s.requirement_id not in known_reqs:
            raise Invalid(f"Scenario {s.id} references unknown requirement {s.requirement_id}")
    scenario_ids = {s.id for s in bundle.scenarios}
    for c in bundle.test_cases:
        if c.scenario_id not in scenario_ids:
            raise Invalid(f"Test case “{c.title}” references scenario {c.scenario_id}, which is not in the file")

    if mode == "replace":
        docs["scenarios"].clear()
        docs["test_cases"].clear()

    id_map: dict[str, str] = {}
    for s in bundle.scenarios:  # fresh ids avoid collisions with existing records
        created = new_scenario(docs, title=s.title, requirement_id=s.requirement_id, source="imported",
                               status=s.status, source_criteria=s.source_criteria, now=now)
        id_map[s.id] = created["id"]
    for c in bundle.test_cases:
        new_case(docs, scenario_id=id_map[c.scenario_id], status=c.status, now=now, data={
            "title": c.title, "kind": c.kind, "steps": c.steps, "expected_result": c.expected_result,
            "priority": c.priority, "test_data": c.test_data,
        })
    add_audit(docs, user=actor, action="Test Design Imported",
              details=f"Imported {len(bundle.scenarios)} scenario(s) and {len(bundle.test_cases)} test case(s) ({mode})", now=now)
    return {"scenariosImported": len(bundle.scenarios), "testCasesImported": len(bundle.test_cases), "mode": mode}
