from __future__ import annotations

from datetime import datetime
from typing import Literal

from .base import ApiModel


class SecurityOverview(ApiModel):
    total_logins: int
    failed_logins: int
    security_alerts: int


class LoginEvent(ApiModel):
    id: str
    user: str
    activity: str
    ip: str
    status: Literal["Success", "Failed"]
    occurred_at: datetime


class AuditLogEntry(ApiModel):
    id: str
    user: str
    action: str
    details: str
    status: str
    occurred_at: datetime


class SecurityAlert(ApiModel):
    id: str
    title: str
    description: str
    severity: Literal["High", "Medium", "Low"]
    status: Literal["Open", "Reviewing", "Resolved"]
    created_at: datetime
