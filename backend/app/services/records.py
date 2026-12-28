"""Helpers that append activity / audit records inside a store transaction."""
from __future__ import annotations

from datetime import datetime

from ..storage import new_id
from ..timeutil import iso

ACTIVITY_CAP = 500
AUDIT_CAP = 5000


def add_activity(docs: dict, *, text: str, who: str, kind: str, now: datetime) -> None:
    docs["activity"].insert(0, {"id": new_id("e"), "text": text, "who": who, "kind": kind, "createdAt": iso(now)})
    del docs["activity"][ACTIVITY_CAP:]


def add_audit(docs: dict, *, user: str, action: str, details: str, now: datetime) -> None:
    docs["audit_logs"].insert(
        0,
        {
            "id": new_id("au"),
            "user": user,
            "action": action,
            "details": details,
            "status": "Completed",
            "occurredAt": iso(now),
        },
    )
    del docs["audit_logs"][AUDIT_CAP:]
