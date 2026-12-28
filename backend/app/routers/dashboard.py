from __future__ import annotations

from fastapi import APIRouter, Depends, Response, status

from ..config import Settings
from ..deps import get_app_settings, get_store
from ..models.dashboard import ActivityItem, DashboardData, Integration, Project, ProjectCreate
from ..services import dashboard as svc
from ..storage import Store
from ..timeutil import humanize_age, parse, utcnow

router = APIRouter(tags=["dashboard"])


@router.get("/dashboard", response_model=DashboardData)
async def get_dashboard(store: Store = Depends(get_store)):
    now = utcnow()
    return await store.read(svc.DASHBOARD_DOCS, lambda d: svc.build_dashboard(d, now))


@router.get("/projects", response_model=list[Project])
async def list_projects(store: Store = Depends(get_store)):
    return await store.read(["projects"], lambda d: d["projects"])


@router.post("/projects", response_model=Project, status_code=status.HTTP_201_CREATED)
async def create_project(
    body: ProjectCreate, store: Store = Depends(get_store), settings: Settings = Depends(get_app_settings)
):
    now = utcnow()
    return await store.run(
        ["projects", "activity", "audit_logs"], lambda d: svc.create_project(d, body, now, settings.actor_name)
    )


@router.post("/projects/{project_id}/activate", response_model=Project)
async def activate_project(
    project_id: str, store: Store = Depends(get_store), settings: Settings = Depends(get_app_settings)
):
    now = utcnow()
    return await store.run(
        ["projects", "activity", "audit_logs"], lambda d: svc.activate_project(d, project_id, now, settings.actor_name)
    )


@router.post("/admin-actions/{action_id}/resolve", status_code=status.HTTP_204_NO_CONTENT)
async def resolve_admin_action(
    action_id: str, store: Store = Depends(get_store), settings: Settings = Depends(get_app_settings)
):
    now = utcnow()
    await store.run(["admin_actions", "audit_logs"], lambda d: svc.resolve_admin_action(d, action_id, now, settings.actor_name))
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/integrations", response_model=list[Integration])
async def list_integrations(store: Store = Depends(get_store)):
    return await store.read(["integrations"], lambda d: d["integrations"])


@router.post("/integrations/{integration_id}/reconnect", response_model=Integration)
async def reconnect_integration(
    integration_id: str, store: Store = Depends(get_store), settings: Settings = Depends(get_app_settings)
):
    now = utcnow()
    return await store.run(
        ["integrations", "activity", "audit_logs"],
        lambda d: svc.reconnect_integration(d, integration_id, now, settings.actor_name),
    )


@router.get("/activity", response_model=list[ActivityItem])
async def list_activity(limit: int = 20, store: Store = Depends(get_store)):
    limit = max(1, min(limit, 100))
    now = utcnow()

    def build(d: dict):
        items = sorted(d["activity"], key=lambda e: parse(e["createdAt"]), reverse=True)[:limit]
        return [
            {"id": e["id"], "text": e["text"], "who": e["who"], "when": humanize_age(e["createdAt"], now), "kind": e["kind"]}
            for e in items
        ]

    return await store.read(["activity"], build)
