

import os
from typing import Any

import requests
from dotenv import load_dotenv

load_dotenv(override=True)


class TestRailService:
    """TestRail API v2 client."""

    def __init__(self):
        self.base_url = os.getenv("TESTRAIL_URL", "").strip().rstrip("/")
        self.email = os.getenv("TESTRAIL_EMAIL", "").strip()
        self.api_key = os.getenv("TESTRAIL_API_KEY", "").strip()
        self.default_project_id = os.getenv("TESTRAIL_PROJECT_ID", "").strip()
        self.default_section_id = os.getenv("TESTRAIL_SECTION_ID", "").strip()

    @property
    def is_configured(self) -> bool:
        return bool(self.base_url and self.email and self.api_key)

    def status(self):
        return {
            "configured": self.is_configured,
            "base_url": self.base_url or None,
            "default_project_id": self.default_project_id or None,
            "default_section_id": self.default_section_id or None,
            "message": (
                "TestRail credentials are configured."
                if self.is_configured
                else "TestRail is optional. Add TESTRAIL_URL, TESTRAIL_EMAIL and TESTRAIL_API_KEY to the backend .env file."
            ),
        }

    def _request(self, method: str, endpoint: str, payload: dict | None = None):
        if not self.is_configured:
            raise RuntimeError(
                "TestRail is not configured. Set TESTRAIL_URL, TESTRAIL_EMAIL and TESTRAIL_API_KEY in the backend .env file."
            )

        url = f"{self.base_url}/index.php?/api/v2/{endpoint.lstrip('/')}"

        try:
            response = requests.request(
                method,
                url,
                auth=(self.email, self.api_key),
                headers={"Content-Type": "application/json"},
                json=payload,
                timeout=30,
            )
        except requests.RequestException as error:
            raise RuntimeError(f"Could not reach TestRail: {error}") from error

        if not response.ok:
            detail = response.text[:1000]
            raise RuntimeError(
                f"TestRail API returned HTTP {response.status_code}: {detail}"
            )

        if not response.content:
            return {}

        try:
            return response.json()
        except ValueError as error:
            raise RuntimeError(
                "TestRail returned an invalid JSON response."
            ) from error

    def get_projects(self):
        result = self._request("GET", "get_projects")
        return result if isinstance(result, list) else result.get("projects", [])

    def test_connection(self):
        projects = self.get_projects()

        return {
            "success": True,
            "message": "Successfully connected to TestRail!",
            "projects_count": len(projects),
            "projects": [
                {
                    "id": project.get("id"),
                    "name": project.get("name"),
                }
                for project in projects
            ],
        }

    def create_project(self, name: str, section_name: str):
        # suite_mode 1 = single suite, the simplest TestRail project type.
        project = self._request("POST", "add_project", {"name": name, "suite_mode": 1})
        result = {"id": project.get("id"), "name": project.get("name", name), "section_error": None}

        # A new project has no sections, and test cases can only be sent to a section.
        try:
            self._request("POST", f"add_section/{result['id']}", {"name": section_name})
        except RuntimeError as error:
            result["section_error"] = str(error)

        return result

    def get_suites(self, project_id: int):
        result = self._request("GET", f"get_suites/{project_id}")
        return result if isinstance(result, list) else result.get("suites", [])

    def get_sections(self, project_id: int, suite_id: int | None = None):
        endpoint = f"get_sections/{project_id}"

        if suite_id is not None:
            endpoint += f"&suite_id={suite_id}"

        result = self._request("GET", endpoint)
        return result if isinstance(result, list) else result.get("sections", [])

    def get_cases(self, project_id: int, section_id: int, suite_id: int | None = None):
        endpoint = f"get_cases/{project_id}"
        if suite_id is not None:
            endpoint += f"&suite_id={suite_id}"
        endpoint += f"&section_id={section_id}&limit=250&offset=0"
        result = self._request("GET", endpoint)
        return result if isinstance(result, list) else result.get("cases", [])

    @staticmethod
    def _priority_id(priority: Any) -> int:
        value = str(priority or "Medium").strip().lower()

        return {
            "low": 1,
            "medium": 2,
            "high": 3,
            "critical": 4,
        }.get(value, 2)

    @staticmethod
    def _case_payload(case: dict):
        steps = case.get("execution_steps") or []
        separated_steps = []

        for step in steps:
            if isinstance(step, dict):
                action = step.get("action") or step.get("test_action") or ""
                expected = step.get("expected_result") or ""
            else:
                action = str(step)
                expected = ""

            if action or expected:
                separated_steps.append({
                    "content": str(action),
                    "expected": str(expected),
                })

        payload = {
            "title": str(
                case.get("title") or "Untitled generated test case"
            )[:250],

            "priority_id": TestRailService._priority_id(
                case.get("priority")
            ),

            "custom_preconds": (
                "\n".join(
                    str(item)
                    for item in case.get("preconditions", [])
                )
                if isinstance(case.get("preconditions"), list)
                else str(case.get("preconditions") or "")
            ),

            "custom_steps_separated": separated_steps,

            "custom_expected": str(
                case.get("expected_result") or ""
            ),
        }

        refs = case.get("test_case_id")

        if refs:
            payload["refs"] = str(refs)

        return payload

    def push_test_cases(
        self,
        project_id: int,
        section_id: int,
        test_cases: list[dict],
        suite_id: int | None = None,
    ):
        if not test_cases:
            raise ValueError("No test cases were supplied.")

        # Validate the selected section.
        sections = self.get_sections(project_id, suite_id)

        matching = next(
            (
                item
                for item in sections
                if int(item.get("id", -1)) == section_id
            ),
            None,
        )

        if matching is None:
            raise ValueError(
                "The selected TestRail section was not found in this project."
            )

        # Retrieve existing cases to prevent duplicate exports.
        endpoint = f"get_cases/{project_id}"

        if suite_id is not None:
            endpoint += f"&suite_id={suite_id}"

        endpoint += f"&section_id={section_id}"

        existing_refs = set()
        offset = 0
        page_size = 250

        while True:
            page_endpoint = (
                f"{endpoint}&limit={page_size}&offset={offset}"
            )

            existing_result = self._request("GET", page_endpoint)

            if isinstance(existing_result, list):
                existing_cases = existing_result
            else:
                existing_cases = existing_result.get("cases", [])

            if not existing_cases:
                break

            for existing in existing_cases:
                refs = existing.get("refs") or ""

                if isinstance(refs, str):
                    existing_refs.update(
                        ref.strip()
                        for ref in refs.split(",")
                        if ref.strip()
                    )

            if len(existing_cases) < page_size:
                break

            offset += len(existing_cases)

        created = []
        skipped = []
        errors = []
        seen_ids = set()

        # Export each test case.
        for case in test_cases:
            source_id = str(
                case.get("test_case_id") or ""
            ).strip()

            title = case.get("title")

            # Skip cases without IDs.
            if not source_id:
                skipped.append({
                    "source_test_case_id": None,
                    "title": title,
                    "reason": "Missing test case ID",
                })
                continue

            # Skip existing or repeated IDs.
            if source_id in existing_refs or source_id in seen_ids:
                skipped.append({
                    "source_test_case_id": source_id,
                    "title": title,
                    "reason": "Duplicate test case ID",
                })
                continue

            try:
                result = self._request(
                    "POST",
                    f"add_case/{section_id}",
                    self._case_payload(case),
                )

                created.append({
                    "source_test_case_id": source_id,
                    "testrail_case_id": result.get("id"),
                    "title": result.get("title", title),
                })

                # Track ID only after successful creation.
                existing_refs.add(source_id)
                seen_ids.add(source_id)

            except Exception as error:
                errors.append({
                    "source_test_case_id": source_id,
                    "title": title,
                    "error": str(error),
                })

        return {
            "success": len(errors) == 0,
            "created_count": len(created),
            "skipped_count": len(skipped),
            "failed_count": len(errors),
            "created": created,
            "skipped": skipped,
            "errors": errors,
        }


testrail_service = TestRailService()
