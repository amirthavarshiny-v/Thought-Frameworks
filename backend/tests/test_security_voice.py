def test_security_overview_matches_ui(client):
    assert client.get("/api/security/overview").json() == {"totalLogins": 1248, "failedLogins": 23, "securityAlerts": 5}


def test_login_activity_newest_first_and_limit(client):
    rows = client.get("/api/security/login-activity?limit=4").json()
    assert [r["user"] for r in rows] == ["Emma Wilson", "Alex Brown", "Sarah Lee", "John Smith"]
    assert rows[2]["status"] == "Failed" and rows[0]["activity"] == "Login"
    assert client.get("/api/security/login-activity?limit=0").status_code == 422
    assert client.get("/api/security/login-activity?limit=9999").status_code == 422


def test_alerts(client):
    alerts = client.get("/api/security/alerts?limit=50").json()
    assert len(alerts) == 6
    assert sum(a["status"] == "Open" for a in alerts) == 3


def test_mutations_are_audited(client):
    client.post("/api/projects", json={"name": "Audited", "unit": "QA"})
    top = client.get("/api/security/audit-logs?limit=1").json()[0]
    assert top["action"] == "Project Created" and "Audited" in top["details"] and top["user"] == "Organization Admin"


def test_voice_upload_stores_file(client, tmp_path):
    r = client.post("/api/transcribe", files={"audio": ("../../evil.webm", b"\x1aE\xdf\xa3audio", "audio/webm;codecs=opus")})
    assert r.status_code == 201
    note = r.json()
    assert note["status"] == "stored" and note["transcript"] is None and note["contentType"] == "audio/webm"
    files = list((tmp_path / "uploads" / "voice").iterdir())
    assert [f.name for f in files] == [f"{note['id']}.webm"]  # client filename ignored
    assert client.get("/api/voice-notes").json()[0]["id"] == note["id"]


def test_voice_upload_rejections(client, tmp_path):
    assert client.post("/api/transcribe", files={"audio": ("a.txt", b"hi", "text/plain")}).status_code == 415
    assert client.post("/api/transcribe", files={"audio": ("a.webm", b"", "audio/webm")}).status_code == 400
    assert client.post("/api/transcribe").status_code == 422
    big = b"0" * (1024 * 1024 + 10)  # limit is 1 MB in the test settings
    assert client.post("/api/transcribe", files={"audio": ("a.webm", big, "audio/webm")}).status_code == 413
    assert not list((tmp_path / "uploads" / "voice").iterdir())  # nothing left behind
