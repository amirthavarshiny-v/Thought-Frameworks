from __future__ import annotations

SECURITY_DOCS = ["login_events", "audit_logs", "security_alerts"]


def overview(docs: dict) -> dict:
    events = docs["login_events"]
    return {
        "totalLogins": sum(1 for e in events if e["status"] == "Success"),
        "failedLogins": sum(1 for e in events if e["status"] == "Failed"),
        "securityAlerts": sum(1 for a in docs["security_alerts"] if a["status"] != "Resolved"),
    }
