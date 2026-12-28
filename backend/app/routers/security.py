from __future__ import annotations

from fastapi import APIRouter, Depends, Query

from ..deps import get_store
from ..models.security import AuditLogEntry, LoginEvent, SecurityAlert, SecurityOverview
from ..services import security as svc
from ..storage import Store
from ..timeutil import parse

router = APIRouter(prefix="/security", tags=["security"])

Limit = Query(default=10, ge=1, le=200)


def _newest(items: list[dict], key: str, limit: int) -> list[dict]:
    return sorted(items, key=lambda i: parse(i[key]), reverse=True)[:limit]


@router.get("/overview", response_model=SecurityOverview)
async def get_overview(store: Store = Depends(get_store)):
    return await store.read(svc.SECURITY_DOCS, svc.overview)


@router.get("/login-activity", response_model=list[LoginEvent])
async def login_activity(limit: int = Limit, store: Store = Depends(get_store)):
    return await store.read(["login_events"], lambda d: _newest(d["login_events"], "occurredAt", limit))


@router.get("/audit-logs", response_model=list[AuditLogEntry])
async def audit_logs(limit: int = Limit, store: Store = Depends(get_store)):
    return await store.read(["audit_logs"], lambda d: _newest(d["audit_logs"], "occurredAt", limit))


@router.get("/alerts", response_model=list[SecurityAlert])
async def alerts(limit: int = Limit, store: Store = Depends(get_store)):
    return await store.read(["security_alerts"], lambda d: _newest(d["security_alerts"], "createdAt", limit))
