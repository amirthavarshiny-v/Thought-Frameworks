"""First-run data seeding. Files that already exist are never touched."""
from __future__ import annotations

from ..config import Settings
from ..storage import Store
from ..timeutil import utcnow
from . import demo

COLLECTIONS = [
    "snapshot",
    "projects",
    "admin_actions",
    "integrations",
    "activity",
    "login_events",
    "audit_logs",
    "security_alerts",
    "requirements",
    "scenarios",
    "test_cases",
    "voice_notes",
]


async def ensure_seeded(store: Store, settings: Settings) -> None:
    now = utcnow()
    builders = demo.build_all(now, with_demo_data=settings.seed_demo_data)
    for name in COLLECTIONS:
        await store.ensure(name, builders[name])
