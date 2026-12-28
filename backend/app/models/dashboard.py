from __future__ import annotations

from typing import Annotated, Literal

from pydantic import Field, StringConstraints, field_validator

from .base import ApiModel

Tone = Literal["brand", "ok", "warn", "danger", "info"]
SetupStatus = Literal["Active", "Ready to Activate", "Needs Review"]
IntegrationStatus = Literal["Connected", "Attention Required", "Disconnected"]

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]


class Stat(ApiModel):
    id: str
    label: str
    value: int
    delta: str
    dir: Literal["up", "flat"]
    period: str
    icon: str
    tone: Tone
    trend: list[int]


class QuickAction(ApiModel):
    id: str
    title: str
    hint: str
    icon: str
    primary: bool = False


class AdminAction(ApiModel):
    id: str
    title: str
    detail: str
    age: str
    icon: str
    tone: Tone


class Project(ApiModel):
    id: str
    name: str
    unit: str
    owner: str | None
    setup: SetupStatus
    integrations: list[str]
    activation: Literal["Active", "Draft"]


class UsersTotal(ApiModel):
    value: int
    delta: str


class UsersRow(ApiModel):
    id: str
    label: str
    value: int
    note: str
    icon: str
    tone: Tone


class RoleMix(ApiModel):
    label: str
    value: int


class UsersAccess(ApiModel):
    total: UsersTotal
    rows: list[UsersRow]
    role_mix: list[RoleMix]


class Integration(ApiModel):
    id: str
    name: str
    status: IntegrationStatus
    meta: str
    sync: str


class OrgBranch(ApiModel):
    id: str
    label: str
    count: int
    unit: str
    icon: str


class OrgStructure(ApiModel):
    name: str
    branches: list[OrgBranch]
    projects: int


class GovernanceItem(ApiModel):
    id: str
    label: str
    status: str
    detail: str
    tone: Tone
    icon: str


class ActivityItem(ApiModel):
    id: str
    text: str
    who: str
    when: str
    kind: Literal["project", "integration", "user", "policy"]


class Org(ApiModel):
    name: str
    health_score: int


class DashboardData(ApiModel):
    org: Org
    stats: list[Stat]
    quick_actions: list[QuickAction]
    admin_actions: list[AdminAction]
    projects: list[Project]
    users_access: UsersAccess
    integrations: list[Integration]
    org_structure: OrgStructure
    governance: list[GovernanceItem]
    activity: list[ActivityItem]


class ProjectCreate(ApiModel):
    name: Name
    unit: Name
    owner: Annotated[str, StringConstraints(strip_whitespace=True, max_length=120)] | None = None

    @field_validator("owner")
    @classmethod
    def blank_owner_is_none(cls, v: str | None) -> str | None:
        return v or None
