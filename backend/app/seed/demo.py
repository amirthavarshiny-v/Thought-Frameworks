from __future__ import annotations

import json
import random
import re
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any, Callable

from ..models.test_design import GeneratedTestCase
from ..services.generator import KIND_ORDER, TemplateGenerator
from ..timeutil import iso

SEED_DIR = Path(__file__).parent


def _offset(text: str) -> timedelta:
    """'2h ago' -> timedelta(hours=2)."""
    m = re.fullmatch(r"(\d+)([mhd]) ago", text)
    if not m:
        return timedelta(0)
    n, unit = int(m.group(1)), m.group(2)
    return timedelta(**{"m": {"minutes": n}, "h": {"hours": n}, "d": {"days": n}}[unit])


def _dashboard_json() -> dict:
    return json.loads((SEED_DIR / "dashboard.json").read_text(encoding="utf-8"))


# ------------------------------------------------------------------ dashboard
def snapshot(with_demo: bool) -> dict:
    if with_demo:
        raw = _dashboard_json()
        live_in_table = sum(
            1 for p in raw["projects"]
            if p["activation"] == "Active"
        )
        headline = next(
            s["value"] for s in raw["stats"]
            if s["id"] == "projects"
        )

        return {
            "org": raw["org"],
            "stats": raw["stats"],
            "statDerivations": {
                "projects": {
                    "source": "active_projects",
                    "offset": headline - live_in_table,
                },
                "pending": {
                    "source": "open_actions",
                    "offset": 0,
                },
            },
            "quickActions": raw["quickActions"],
            "usersAccess": raw["usersAccess"],
            "orgStructure": raw["orgStructure"],
            "governance": raw["governance"],
        }

    return {
        "org": {
            "name": "Thought Frameworks",
            "health_score": 0,
        },
        "stats": [],
        "statDerivations": {},
        "quickActions": [],
        "usersAccess": {
            "total": {"value": 0, "delta": ""},
            "rows": [],
            "role_mix": [],
        },
        "orgStructure": {
            "name": "Thought Frameworks",
            "branches": [],
            "projects": 0,
        },
        "governance": [],
    }

def admin_actions(now: datetime) -> list[dict]:
    out = []
    for i, a in enumerate(_dashboard_json()["adminActions"]):
        created = now - _offset(a["age"]) - timedelta(seconds=i)
        out.append({"id": a["id"], "title": a["title"], "detail": a["detail"], "icon": a["icon"],
                    "tone": a["tone"], "createdAt": iso(created), "resolvedAt": None})
    return out


def activity(now: datetime) -> list[dict]:
    out = []
    for i, e in enumerate(_dashboard_json()["activity"]):
        created = now - _offset(e["when"]) - timedelta(seconds=i)
        out.append({"id": e["id"], "text": e["text"], "who": e["who"], "kind": e["kind"], "createdAt": iso(created)})
    return out


# ------------------------------------------------------------------- security
_USERS = ["John Smith", "Sarah Lee", "Alex Brown", "Emma Wilson", "Priya Desai", "Michael Torres", "James Wilson", "Alex Kim"]


def login_events(now: datetime) -> list[dict]:
    recent = [  # (user, ip, status, minutes ago)
        ("Emma Wilson", "192.168.1.25", "Success", 30),
        ("Alex Brown", "192.168.1.20", "Success", 80),
        ("Sarah Lee", "192.168.1.15", "Failed", 135),
        ("John Smith", "192.168.1.10", "Success", 180),
    ]
    rows = [(u, ip, st, now - timedelta(minutes=m)) for u, ip, st, m in recent]
    rng = random.Random(20261214)  # deterministic history
    older = [("Success", 1245), ("Failed", 22)]  # brings totals to 1,248 successful / 23 failed
    for status, count in older:
        for _ in range(count):
            when = now - timedelta(minutes=rng.randint(6 * 60, 30 * 24 * 60))
            rows.append((rng.choice(_USERS), f"192.168.1.{rng.randint(10, 60)}", status, when))
    rows.sort(key=lambda r: r[3], reverse=True)
    return [
        {"id": f"lg-{i + 1:05d}", "user": u, "activity": "Login", "ip": ip, "status": st, "occurredAt": iso(when)}
        for i, (u, ip, st, when) in enumerate(rows)
    ]


def audit_logs(now: datetime) -> list[dict]:
    rows = [
        ("Emma Wilson", "Settings Updated", "Modified organization preferences", 50),
        ("Alex Brown", "Access Modified", "Updated project access permissions", 110),
        ("Sarah Lee", "Project Created", "Created a new organization project", 160),
        ("John Smith", "Role Updated", "Changed Sarah Lee role to Administrator", 195),
    ]
    return [
        {"id": f"au-seed{i}", "user": u, "action": a, "details": d, "status": "Completed",
         "occurredAt": iso(now - timedelta(minutes=m))}
        for i, (u, a, d, m) in enumerate(rows)
    ]


def security_alerts(now: datetime) -> list[dict]:
    rows = [
        ("Multiple Failed Logins", "Repeated unsuccessful login attempts detected.", "High", "Open", 40),
        ("Unusual Login", "Login detected from an unfamiliar location.", "Medium", "Reviewing", 90),
        ("Permission Change", "User access permissions were modified.", "Low", "Resolved", 150),
        ("Suspicious Activity", "Unusual account activity detected.", "High", "Open", 200),
        ("Service Token Expiring", "A service token expires in 7 days.", "Medium", "Open", 60 * 24),
        ("New Device Sign-in", "A previously unseen device signed in.", "Low", "Reviewing", 60 * 30),
    ]
    return [
        {"id": f"al-{i + 1:03d}", "title": t, "description": d, "severity": sev, "status": st,
         "createdAt": iso(now - timedelta(minutes=m))}
        for i, (t, d, sev, st, m) in enumerate(rows)
    ]


# ---------------------------------------------------------------- test design
REQUIREMENTS = [
    {
        "id": "REQ-101", "title": "User authentication", "status": "Approved",
        "description": "Users sign in with credentials and keep a secure session.",
        "acceptanceCriteria": [
            "Valid user login", "Invalid password handling", "Account lockout after repeated failed logins",
            "Session expires after inactivity", "Logout invalidates the session",
            "Remember-me keeps the user signed in", "Multi-factor prompt for privileged accounts",
        ],
    },
    {
        "id": "REQ-102", "title": "Password recovery", "status": "Approved",
        "description": "Users can securely reset a forgotten password.",
        "acceptanceCriteria": [
            "Reset link is emailed to a registered address", "Reset link works only once",
            "Expired reset link is rejected", "Weak new passwords are rejected",
            "Unknown email gets a neutral response", "User is notified after a password change",
            "Reset requests are rate limited",
        ],
    },
    {
        "id": "REQ-103", "title": "Role-based access control", "status": "Approved",
        "description": "Access to features and data depends on the user's role.",
        "acceptanceCriteria": [
            "Role permission boundary", "Admin can assign roles to users", "Viewer cannot modify project data",
            "Project owner manages project members only", "Role changes take effect immediately",
            "Denied access is recorded in the audit log", "Temporary elevated access expires automatically",
        ],
    },
    {
        "id": "REQ-104", "title": "Audit trail export", "status": "In Review",
        "description": "Administrators can export the audit trail for compliance reviews.",
        "acceptanceCriteria": ["Export covers a chosen date range", "Export excludes secrets and tokens"],
    },
]

# (requirement, criterion index, status) in creation order. The first three
# reproduce TS-001..TS-003 from the design screenshot.
_SCENARIO_PLAN = [
    ("REQ-101", 0, "Approved"), ("REQ-101", 1, "Review"), ("REQ-103", 0, "Review"),
    ("REQ-101", 2, "Approved"), ("REQ-101", 3, "Review"), ("REQ-101", 4, "Approved"), ("REQ-101", 5, "Approved"),
    ("REQ-102", 0, "Approved"), ("REQ-102", 1, "Approved"), ("REQ-102", 2, "Review"),
    ("REQ-102", 3, "Approved"), ("REQ-102", 4, "Approved"), ("REQ-102", 5, "Approved"),
    ("REQ-103", 1, "Approved"), ("REQ-103", 2, "Approved"), ("REQ-103", 3, "Approved"),
    ("REQ-103", 4, "Review"), ("REQ-103", 5, "Approved"),
]  # 18 scenarios: 13 approved, 5 awaiting review -> 72%

_EXPLICIT_CASES = [  # TC-001..TC-003 as shown in the screenshot
    ("TS-001", "positive", GeneratedTestCase(
        title="Login with valid credentials", kind="positive",
        steps=["Open the sign-in page.", "Enter a registered email and the correct password.", "Select Sign in."],
        expected_result="The user is signed in and lands on the dashboard.", priority="High",
        test_data="Registered user with a valid password")),
    ("TS-002", "negative", GeneratedTestCase(
        title="Login with invalid password", kind="negative",
        steps=["Open the sign-in page.", "Enter a registered email and a wrong password.", "Select Sign in."],
        expected_result="Sign-in is refused with a generic error and the failed attempt is counted.", priority="High",
        test_data="Registered user with an incorrect password")),
    ("TS-003", "negative", GeneratedTestCase(
        title="Unauthorized access blocked", kind="negative",
        steps=["Sign in as a Viewer.", "Open a restricted admin page directly by URL.", "Observe the response."],
        expected_result="Access is denied with a 403 message and no restricted data is shown.", priority="High",
        test_data="Viewer account; admin-only URL")),
]


def requirements() -> list[dict]:
    return json.loads(json.dumps(REQUIREMENTS))


def scenarios(now: datetime) -> list[dict]:
    reqs = {r["id"]: r for r in REQUIREMENTS}
    out = []
    for i, (rid, idx, status) in enumerate(_SCENARIO_PLAN, 1):
        criterion = reqs[rid]["acceptanceCriteria"][idx]
        stamp = iso(now - timedelta(days=3, minutes=i))
        out.append({"id": f"TS-{i:03d}", "title": criterion, "requirementId": rid, "status": status, "source": "ai",
                    "sourceCriteria": [criterion], "createdAt": stamp, "updatedAt": stamp})
    return out


def test_cases(now: datetime) -> list[dict]:
    """46 cases: three hand-written ones plus template-built ones (3 per scenario for the
    first ten scenarios, 2 for the rest)."""
    scs = scenarios(now)
    req_title = {r["id"]: r["title"] for r in REQUIREMENTS}
    out: list[dict] = []

    def add(sid: str, g: GeneratedTestCase, status: str) -> None:
        stamp = iso(now - timedelta(days=2, minutes=len(out)))
        out.append({"id": f"TC-{len(out) + 1:03d}", "title": g.title, "scenarioId": sid, "kind": g.kind,
                    "steps": g.steps, "expectedResult": g.expected_result, "priority": g.priority,
                    "testData": g.test_data, "status": status, "createdAt": stamp, "updatedAt": stamp})

    status_of = {s["id"]: ("Approved" if s["status"] == "Approved" else "Draft") for s in scs}
    explicit_kind = {}
    for sid, kind, case in _EXPLICIT_CASES:
        add(sid, case, status_of[sid])
        explicit_kind[sid] = kind
    for n, s in enumerate(scs):
        want = 3 if n < 10 else 2
        have = 1 if s["id"] in explicit_kind else 0
        kinds = [k for k in KIND_ORDER if k != explicit_kind.get(s["id"])][: want - have]
        for k in kinds:
            add(s["id"], TemplateGenerator.build_case(s["title"], req_title[s["requirementId"]], k), status_of[s["id"]])
    return out


# ------------------------------------------------------------------ assembly
def build_all(now: datetime, with_demo_data: bool) -> dict[str, Callable[[], Any]]:
    def demo(fn: Callable[[], Any]) -> Callable[[], Any]:
        return fn if with_demo_data else (lambda: [])

    raw = _dashboard_json() if with_demo_data else {}

    return {
        "snapshot": lambda: snapshot(with_demo_data),
        "projects": demo(lambda: raw["projects"]),
        "admin_actions": demo(lambda: admin_actions(now)),
        "integrations": demo(lambda: raw["integrations"]),
        "activity": demo(lambda: activity(now)),
        "login_events": demo(lambda: login_events(now)),
        "audit_logs": demo(lambda: audit_logs(now)),
        "security_alerts": demo(lambda: security_alerts(now)),
        "requirements": demo(requirements),
        "scenarios": demo(lambda: scenarios(now)),
        "test_cases": demo(lambda: test_cases(now)),
        "voice_notes": lambda: [],
    }
