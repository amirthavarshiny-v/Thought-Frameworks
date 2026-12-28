import csv
import io
import json

TD = "/api/test-design"


def test_summary_matches_design(client):
    s = client.get(f"{TD}/summary").json()
    assert s["approvedRequirements"] == 3
    assert s["scenarios"] == {"total": 18, "approved": 13, "awaitingReview": 5}
    assert s["testCases"]["total"] == 46
    assert s["scenarioApprovalPct"] == 72


def test_seed_rows_match_screenshot(client):
    sc = {s["id"]: s for s in client.get(f"{TD}/scenarios").json()}
    assert (sc["TS-001"]["title"], sc["TS-001"]["requirementId"], sc["TS-001"]["status"]) == ("Valid user login", "REQ-101", "Approved")
    assert (sc["TS-002"]["title"], sc["TS-002"]["status"]) == ("Invalid password handling", "Review")
    assert (sc["TS-003"]["title"], sc["TS-003"]["requirementId"]) == ("Role permission boundary", "REQ-103")
    tcs = client.get(f"{TD}/test-cases").json()
    assert [(c["id"], c["title"]) for c in tcs[:3]] == [
        ("TC-001", "Login with valid credentials"),
        ("TC-002", "Login with invalid password"),
        ("TC-003", "Unauthorized access blocked"),
    ]
    assert client.get(f"{TD}/scenarios?status=Review").json().__len__() == 5
    assert all(s["requirementId"] == "REQ-102" for s in client.get(f"{TD}/scenarios?requirementId=REQ-102").json())
    assert client.get(f"{TD}/scenarios?status=Bogus").status_code == 422


def test_scenario_detail_and_404(client):
    d = client.get(f"{TD}/scenarios/TS-001").json()
    assert d["testCases"][0]["id"] == "TC-001" and len(d["testCases"]) == 3
    assert client.get(f"{TD}/scenarios/TS-999").status_code == 404


def test_generate_scenarios_only_for_uncovered_criteria(client):
    r = client.post(f"{TD}/generate", json={})
    assert r.status_code == 200
    created = r.json()["created"]
    assert len(created) == 3 and {c["requirementId"] for c in created} == {"REQ-101", "REQ-102", "REQ-103"}
    assert all(c["status"] == "Review" and c["source"] == "ai" for c in created)
    assert created[0]["id"] == "TS-019"
    again = client.post(f"{TD}/generate", json={}).json()
    assert again["created"] == [] and set(again["skippedRequirements"]) == {"REQ-101", "REQ-102", "REQ-103"}
    assert client.get(f"{TD}/summary").json()["scenarios"]["total"] == 21


def test_generate_rejects_unapproved_and_unknown_requirements(client):
    assert client.post(f"{TD}/generate", json={"requirementIds": ["REQ-104"]}).status_code == 409
    assert client.post(f"{TD}/generate", json={"requirementIds": ["REQ-999"]}).status_code == 404


def test_deleting_a_scenario_uncovers_its_criterion(client):
    assert client.delete(f"{TD}/scenarios/TS-001").status_code == 204
    again = client.post(f"{TD}/generate", json={"requirementIds": ["REQ-101"]}).json()
    assert [c["title"] for c in again["created"]] == ["Valid user login", "Multi-factor prompt for privileged accounts"]


def test_approve_edit_reopens_review(client):
    s = client.post(f"{TD}/scenarios/TS-002/approve").json()
    assert s["status"] == "Approved"
    assert client.get(f"{TD}/summary").json()["scenarios"]["awaitingReview"] == 4
    s = client.patch(f"{TD}/scenarios/TS-002", json={"title": "Wrong password is rejected"}).json()
    assert s["status"] == "Review" and s["title"] == "Wrong password is rejected"
    assert client.patch(f"{TD}/scenarios/TS-002", json={"title": ""}).status_code == 422
    assert client.post(f"{TD}/scenarios/TS-404/approve").status_code == 404


def test_manual_create_validates_requirement(client):
    r = client.post(f"{TD}/scenarios", json={"title": "Custom scenario", "requirementId": "REQ-101"})
    assert r.status_code == 201 and r.json()["source"] == "manual" and r.json()["status"] == "Review"
    assert client.post(f"{TD}/scenarios", json={"title": "x", "requirementId": "REQ-000"}).status_code == 404


def test_delete_scenario_cascades_to_cases(client):
    before = client.get(f"{TD}/summary").json()["testCases"]["total"]
    assert client.delete(f"{TD}/scenarios/TS-001").status_code == 204
    assert client.get(f"{TD}/summary").json()["testCases"]["total"] == before - 3
    assert client.get(f"{TD}/test-cases/TC-001").status_code == 404


def test_merge_scenarios(client):
    r = client.post(f"{TD}/scenarios/merge", json={"scenarioIds": ["TS-001", "TS-002"], "title": "Login outcomes"})
    assert r.status_code == 201
    m = r.json()
    assert m["source"] == "merged" and m["status"] == "Review" and m["id"] == "TS-019"
    assert len(m["sourceCriteria"]) == 2
    detail = client.get(f"{TD}/scenarios/{m['id']}").json()
    assert len(detail["testCases"]) == 6  # 3 + 3 moved over, none lost
    assert client.get(f"{TD}/scenarios/TS-001").status_code == 404
    # merged criteria stay covered: nothing to regenerate for REQ-101 beyond the one uncovered criterion
    gen = client.post(f"{TD}/generate", json={"requirementIds": ["REQ-101"]}).json()
    assert [c["title"] for c in gen["created"]] == ["Multi-factor prompt for privileged accounts"]


def test_merge_validation(client):
    assert client.post(f"{TD}/scenarios/merge", json={"scenarioIds": ["TS-001"]}).status_code == 422
    assert client.post(f"{TD}/scenarios/merge", json={"scenarioIds": ["TS-001", "TS-001"]}).status_code == 422
    assert client.post(f"{TD}/scenarios/merge", json={"scenarioIds": ["TS-001", "TS-003"]}).status_code == 409  # different requirements
    assert client.post(f"{TD}/scenarios/merge", json={"scenarioIds": ["TS-001", "TS-999"]}).status_code == 404


def test_generate_cases_adds_only_missing_kinds(client):
    new = client.post(f"{TD}/scenarios", json={"title": "Export to PDF", "requirementId": "REQ-101"}).json()
    r = client.post(f"{TD}/scenarios/{new['id']}/test-cases/generate", json={"count": 2})
    assert r.status_code == 201
    cases = r.json()
    assert [c["kind"] for c in cases] == ["positive", "negative"] and all(c["status"] == "Draft" for c in cases)
    assert all(c["steps"] and c["expectedResult"] for c in cases)
    more = client.post(f"{TD}/scenarios/{new['id']}/test-cases/generate", json={"count": 3}).json()
    assert [c["kind"] for c in more] == ["boundary"]
    assert client.post(f"{TD}/scenarios/{new['id']}/test-cases/generate", json={}).json() == []
    replaced = client.post(f"{TD}/scenarios/{new['id']}/test-cases/generate", json={"count": 1, "replace": True}).json()
    assert len(replaced) == 1
    assert len(client.get(f"{TD}/scenarios/{new['id']}").json()["testCases"]) == 1
    assert client.post(f"{TD}/scenarios/{new['id']}/test-cases/generate", json={"count": 9}).status_code == 422
    assert client.post(f"{TD}/scenarios/TS-999/test-cases/generate").status_code == 404


def test_edit_and_approve_test_case(client):
    assert client.post(f"{TD}/test-cases/TC-001/approve").json()["status"] == "Approved"
    r = client.patch(f"{TD}/test-cases/TC-001", json={"steps": ["Open page", "Sign in"], "priority": "Low"})
    c = r.json()
    assert c["steps"] == ["Open page", "Sign in"] and c["priority"] == "Low" and c["status"] == "Draft"
    assert client.patch(f"{TD}/test-cases/TC-001", json={}).status_code == 422
    assert client.patch(f"{TD}/test-cases/TC-001", json={"steps": []}).status_code == 422
    assert client.patch(f"{TD}/test-cases/TC-001", json={"title": None}).status_code == 422
    assert client.patch(f"{TD}/test-cases/TC-999", json={"title": "x"}).status_code == 404
    assert client.delete(f"{TD}/test-cases/TC-001").status_code == 204
    assert client.get(f"{TD}/test-cases/TC-001").status_code == 404


def test_csv_export_and_formula_injection(client):
    client.patch(f"{TD}/test-cases/TC-001", json={"title": '=HYPERLINK("http://evil","x")'})
    r = client.get(f"{TD}/test-cases/export?format=csv")
    assert r.status_code == 200 and "attachment" in r.headers["content-disposition"]
    rows = list(csv.reader(io.StringIO(r.text.lstrip("\ufeff"))))
    assert rows[0][:3] == ["Test case ID", "Title", "Scenario ID"] and len(rows) == 47
    first = next(row for row in rows if row[0] == "TC-001")
    assert first[1].startswith("'=")  # neutralised
    assert first[3] == "REQ-101"
    js = client.get(f"{TD}/test-cases/export?format=json").json()
    assert len(js) == 46
    assert client.get(f"{TD}/test-cases/export?format=xml").status_code == 422


def test_export_then_import_roundtrip(client):
    bundle = client.get(f"{TD}/export")
    assert "attachment" in bundle.headers["content-disposition"]
    data = bundle.json()
    assert data["version"] == 1 and len(data["scenarios"]) == 18 and len(data["testCases"]) == 46

    r = client.post(f"{TD}/import?mode=replace", files={"file": ("t.json", json.dumps(data), "application/json")})
    assert r.status_code == 200 and r.json() == {"scenariosImported": 18, "testCasesImported": 46, "mode": "replace"}
    s = client.get(f"{TD}/summary").json()
    assert s["scenarios"]["total"] == 18 and s["testCases"]["total"] == 46 and s["scenarioApprovalPct"] == 72

    r = client.post(f"{TD}/import", files={"file": ("t.json", json.dumps(data), "application/json")})  # merge
    assert client.get(f"{TD}/summary").json()["scenarios"]["total"] == 36
    detail = client.get(f"{TD}/scenarios/TS-019").json()
    assert detail["source"] == "imported" and len(detail["testCases"]) == 3  # cases follow remapped ids


def test_import_validation(client):
    def post(payload, name="t.json"):
        raw = payload if isinstance(payload, (bytes, str)) else json.dumps(payload)
        return client.post(f"{TD}/import", files={"file": (name, raw, "application/json")})

    assert post("not json").status_code == 422
    assert post({"version": 2}).status_code == 422
    bad_req = {"scenarios": [{"id": "X1", "title": "t", "requirementId": "REQ-999"}], "testCases": []}
    assert post(bad_req).status_code == 422
    orphan = {"scenarios": [], "testCases": [{"title": "t", "scenarioId": "X1", "steps": ["s"]}]}
    r = post(orphan)
    assert r.status_code == 422 and "X1" in r.json()["detail"]
    dup = {"scenarios": [{"id": "A", "title": "t", "requirementId": "REQ-101"}] * 2}
    assert post(dup).status_code == 422
    assert post(b"x" * (5 * 1024 * 1024 + 1)).status_code == 413
    assert client.get(f"{TD}/summary").json()["scenarios"]["total"] == 18  # failed imports change nothing
    assert client.post(f"{TD}/import?mode=wipe", files={"file": ("t.json", "{}", "application/json")}).status_code == 422
