from __future__ import annotations

from datetime import datetime

from ..errors import Conflict, NotFound
from ..models.dashboard import ProjectCreate
from ..storage import new_id
from ..timeutil import humanize_age, parse
from .records import add_activity, add_audit

DASHBOARD_DOCS = ["snapshot", "projects", "admin_actions", "integrations", "activity"]
ACTIVITY_LIMIT = 6


def _open_actions(docs: dict) -> list[dict]:
    items = [a for a in docs["admin_actions"] if not a.get("resolvedAt")]
    return sorted(items, key=lambda a: parse(a["createdAt"]), reverse=True)


def _derived_stat_value(source: str, docs: dict) -> int:
    if source == "active_projects":
        return sum(1 for p in docs["projects"] if p["activation"] == "Active")
    if source == "open_actions":
        return len(_open_actions(docs))
    raise ValueError(f"unknown stat source {source!r}")


def build_dashboard(docs: dict, now: datetime) -> dict:
    snap = docs["snapshot"]
    derive = snap.get("statDerivations", {})

    stats = []
    for stat in snap["stats"]:
        stat = {**stat, "trend": list(stat["trend"])}
        rule = derive.get(stat["id"])
        if rule:
            # Org-wide totals are larger than what's listed on this page, so a
            # stored offset keeps the headline number consistent with the table.
            stat["value"] = rule["offset"] + _derived_stat_value(rule["source"], docs)
            stat["trend"][-1] = stat["value"]
        stats.append(stat)

    activity = sorted(docs["activity"], key=lambda e: parse(e["createdAt"]), reverse=True)[:ACTIVITY_LIMIT]

    return {
        "org": snap["org"],
        "stats": stats,
        "quickActions": snap["quickActions"],
        "adminActions": [
            {
                "id": a["id"],
                "title": a["title"],
                "detail": a["detail"],
                "age": humanize_age(a["createdAt"], now),
                "icon": a["icon"],
                "tone": a["tone"],
            }
            for a in _open_actions(docs)
        ],
        "projects": docs["projects"],
        "usersAccess": snap["usersAccess"],
        "integrations": docs["integrations"],
        "orgStructure": snap["orgStructure"],
        "governance": snap["governance"],
        "activity": [
            {"id": e["id"], "text": e["text"], "who": e["who"], "when": humanize_age(e["createdAt"], now), "kind": e["kind"]}
            for e in activity
        ],
    }


def create_project(docs: dict, payload: ProjectCreate, now: datetime, actor: str) -> dict:
    clash = any(
        p["name"].casefold() == payload.name.casefold() and p["unit"].casefold() == payload.unit.casefold()
        for p in docs["projects"]
    )
    if clash:
        raise Conflict(f"A project named “{payload.name}” already exists in {payload.unit}")
    project = {
        "id": new_id("p"),
        "name": payload.name,
        "unit": payload.unit,
        "owner": payload.owner,
        "setup": "Needs Review",
        "integrations": [],
        "activation": "Draft",
    }
    docs["projects"].insert(0, project)
    add_activity(docs, text=f"Project “{payload.name}” created", who=actor, kind="project", now=now)
    add_audit(docs, user=actor, action="Project Created", details=f"Created project “{payload.name}” in {payload.unit}", now=now)
    return project


def activate_project(docs: dict, project_id: str, now: datetime, actor: str) -> dict:
    project = next((p for p in docs["projects"] if p["id"] == project_id), None)
    if project is None:
        raise NotFound(f"Project {project_id} not found")
    if project["activation"] == "Active":
        return project  # idempotent
    if project["setup"] != "Ready to Activate":
        raise Conflict(f"“{project['name']}” is not ready to activate (setup status: {project['setup']})")
    if not project["owner"]:
        raise Conflict(f"“{project['name']}” needs an owner before it can be activated")
    project["setup"] = "Active"
    project["activation"] = "Active"
    add_activity(docs, text=f"Project “{project['name']}” activated", who=actor, kind="project", now=now)
    add_audit(docs, user=actor, action="Project Activated", details=f"Activated project “{project['name']}”", now=now)
    return project


def resolve_admin_action(docs: dict, action_id: str, now: datetime, actor: str) -> None:
    action = next((a for a in docs["admin_actions"] if a["id"] == action_id), None)
    if action is None:
        raise NotFound(f"Admin action {action_id} not found")
    if action.get("resolvedAt"):
        return  # idempotent
    action["resolvedAt"] = now.isoformat(timespec="seconds")
    add_audit(docs, user=actor, action="Admin Action Resolved", details=action["title"], now=now)


def reconnect_integration(docs: dict, integration_id: str, now: datetime, actor: str) -> dict:
    item = next((i for i in docs["integrations"] if i["id"] == integration_id), None)
    if item is None:
        raise NotFound(f"Integration {integration_id} not found")
    if item["status"] == "Connected":
        return item  # idempotent
    item["status"] = "Connected"
    item["sync"] = "Synced just now"
    add_activity(docs, text=f"{item['name']} connector reconnected", who=actor, kind="integration", now=now)
    add_audit(docs, user=actor, action="Integration Reconnected", details=f"Reconnected {item['name']}", now=now)
    return item
