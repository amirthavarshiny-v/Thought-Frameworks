def stat(data, sid):
    return next(s["value"] for s in data["stats"] if s["id"] == sid)


def test_dashboard_matches_frontend_contract(client):
    d = client.get("/api/dashboard").json()
    assert set(d) == {"org", "stats", "quickActions", "adminActions", "projects", "usersAccess",
                      "integrations", "orgStructure", "governance", "activity"}
    assert d["org"]["healthScore"] == 91
    assert stat(d, "projects") == 12 and stat(d, "pending") == 6
    assert d["adminActions"][0]["age"] == "2h ago"
    assert d["projects"][1]["owner"] is None
    assert d["usersAccess"]["roleMix"][0] == {"label": "Admins", "value": 6}
    assert len(d["activity"]) <= 6


def test_create_project(client):
    r = client.post("/api/projects", json={"name": "  Billing  ", "unit": "Finance", "owner": ""})
    assert r.status_code == 201
    p = r.json()
    assert p["name"] == "Billing" and p["owner"] is None
    assert (p["setup"], p["activation"], p["integrations"]) == ("Needs Review", "Draft", [])
    d = client.get("/api/dashboard").json()
    assert d["projects"][0]["id"] == p["id"]
    assert d["activity"][0]["text"] == "Project “Billing” created"
    assert stat(d, "projects") == 12  # a draft is not live


def test_create_project_validation_and_duplicates(client):
    assert client.post("/api/projects", json={"name": " ", "unit": "x"}).status_code == 422
    assert client.post("/api/projects", json={"name": "x" * 121, "unit": "x"}).status_code == 422
    assert client.post("/api/projects", json={"unit": "x"}).status_code == 422
    body = {"name": "Project Alpha", "unit": "commercial"}
    assert client.post("/api/projects", json=body).status_code == 409


def test_activate_project_rules(client):
    r = client.post("/api/projects/p1/activate")
    assert r.status_code == 200 and r.json()["activation"] == "Active" and r.json()["setup"] == "Active"
    d = client.get("/api/dashboard").json()
    assert stat(d, "projects") == 13
    assert d["activity"][0]["text"] == "Project “Fire Safety Platform” activated"
    # idempotent: no second activity entry, no double count
    assert client.post("/api/projects/p1/activate").status_code == 200
    d2 = client.get("/api/dashboard").json()
    assert stat(d2, "projects") == 13 and d2["activity"][0]["id"] == d["activity"][0]["id"]
    # not ready / unknown
    assert client.post("/api/projects/p2/activate").status_code == 409
    assert client.post("/api/projects/nope/activate").status_code == 404


def test_resolve_admin_action(client):
    assert client.post("/api/admin-actions/a1/resolve").status_code == 204
    d = client.get("/api/dashboard").json()
    assert stat(d, "pending") == 5 and all(a["id"] != "a1" for a in d["adminActions"])
    assert client.post("/api/admin-actions/a1/resolve").status_code == 204  # idempotent
    assert client.post("/api/admin-actions/zzz/resolve").status_code == 404


def test_reconnect_integration(client):
    r = client.post("/api/integrations/github/reconnect")
    assert r.status_code == 200 and r.json()["status"] == "Connected" and r.json()["sync"] == "Synced just now"
    assert client.post("/api/integrations/jenkins/reconnect").json()["status"] == "Connected"
    assert client.post("/api/integrations/nope/reconnect").status_code == 404
    assert client.get("/api/dashboard").json()["activity"][0]["kind"] == "integration"


def test_state_persists_across_restarts(tmp_path):
    from fastapi.testclient import TestClient
    from app.config import Settings
    from app.main import create_app

    cfg = Settings(data_dir=tmp_path)
    with TestClient(create_app(cfg)) as c:
        c.post("/api/projects/p1/activate")
    with TestClient(create_app(cfg)) as c:  # second boot must not re-seed over the changes
        projects = {p["id"]: p for p in c.get("/api/projects").json()}
        assert projects["p1"]["activation"] == "Active"


def test_demo_seed_can_be_disabled(empty_client):
    d = empty_client.get("/api/dashboard").json()
    assert d["projects"] == [] and d["adminActions"] == [] and d["activity"] == []
    assert empty_client.get("/api/test-design/summary").json()["scenarios"]["total"] == 0
