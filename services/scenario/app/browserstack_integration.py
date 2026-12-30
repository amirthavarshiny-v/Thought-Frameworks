
"""BrowserStack account connection and Selenium execution reporting."""

import csv
import os
import json
import re
import time
from io import BytesIO, StringIO
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import httpx
from fastapi import APIRouter, HTTPException, Query, Response
from pydantic import BaseModel, Field

# Load services/scenario/.env if python-dotenv is installed.
# Existing process environment variables take precedence.
try:
    from dotenv import load_dotenv

    load_dotenv(Path(__file__).resolve().parents[1] / ".env", override=False)
except ImportError:
    pass

router = APIRouter(prefix="/api/browserstack", tags=["BrowserStack"])

API_BASE = "https://api.browserstack.com/automate"


def _normalise_browser(value: str) -> str:
    """Normalise frontend browser labels without silently changing browsers."""
    key = re.sub(r"[\s_-]+", "", (value or "").strip().lower())
    aliases = {
        "chrome": "chrome",
        "firefox": "firefox",
        "edge": "edge",
        "safari": "safari",
        "ie": "ie",
        "internetexplorer": "ie",
        "opera": "opera",
        "chromefortesting": "chromefortesting",
    }
    if key not in aliases:
        raise HTTPException(
            status_code=422,
            detail=(
                "Unsupported browser. Choose Chrome, Firefox, Edge, Safari, "
                "IE, Opera, or Chrome for Testing."
            ),
        )
    return aliases[key]


def _browserstack_combo_matches(
    item: dict,
    browser_name: str,
    selected_os: str,
    selected_os_version: str,
    browser_version: str,
) -> bool:
    """Match a requested desktop combination against BrowserStack's live API."""
    item_browser = str(item.get("browser", item.get("browserName", ""))).strip().lower()
    item_os = str(item.get("os", "")).strip().lower()
    item_os_version = str(item.get("os_version", item.get("osVersion", ""))).strip().lower()

    if item_browser != browser_name.lower():
        return False
    if item_os != selected_os.lower() or item_os_version != selected_os_version.lower():
        return False

    requested_version = (browser_version or "latest").strip().lower()
    if requested_version in {"latest", "latest-beta"}:
        return True
    if re.fullmatch(r"latest-\\d+", requested_version):
        return True

    available_version = str(
        item.get("browser_version", item.get("browserVersion", ""))
    ).strip().lower()
    return requested_version == available_version


# --------------------------------------------------
# BrowserStack environment credentials
# --------------------------------------------------

def _connection() -> dict:
    """Read BrowserStack credentials from environment variables."""

    username = os.getenv("BROWSERSTACK_USERNAME", "").strip()
    access_key = os.getenv("BROWSERSTACK_ACCESS_KEY", "").strip()

    if not username or not access_key:
        raise HTTPException(
            status_code=503,
            detail=(
                "BrowserStack credentials are missing. "
                "Configure BROWSERSTACK_USERNAME and "
                "BROWSERSTACK_ACCESS_KEY in services/scenario/.env."
            ),
        )

    return {
        "username": username,
        "access_key": access_key,
    }


async def _request(path: str, *, params: dict | None = None) -> Any:
    credentials = _connection()

    async with httpx.AsyncClient(timeout=35) as client:
        response = await client.get(
            f"{API_BASE}/{path.lstrip('/')}",
            params=params,
            auth=(
                credentials["username"],
                credentials["access_key"],
            ),
            headers={"Accept": "application/json"},
        )

    if response.status_code == 401:
        raise HTTPException(
            status_code=401,
            detail="BrowserStack rejected the configured credentials.",
        )

    if response.is_error:
        try:
            detail = response.json()
        except ValueError:
            detail = response.text[:500]

        raise HTTPException(
            status_code=response.status_code,
            detail={
                "message": "BrowserStack API request failed",
                "browserstack": detail,
            },
        )

    if not response.content:
        return {}

    return response.json()


# --------------------------------------------------
# Account connection and status
# --------------------------------------------------

@router.get("/status")
async def browserstack_status():
    """Check whether environment credentials are valid."""

    try:
        await _request("browsers.json")

        return {
            "connected": True,
            "message": "BrowserStack account connected successfully.",
        }

    except HTTPException as exc:
        if exc.status_code in {401, 503}:
            return {
                "connected": False,
                "message": exc.detail,
            }
        raise


@router.post("/connect")
async def browserstack_connect():
    """Validate credentials configured in .env."""

    await _request("browsers.json")

    return {
        "connected": True,
        "message": "BrowserStack account connected successfully.",
    }


@router.delete("/disconnect")
async def browserstack_disconnect():
    """Credentials are managed through environment variables."""

    return {
        "connected": False,
        "message": (
            "BrowserStack credentials are managed through .env. "
            "Remove the environment variables and restart the backend "
            "to disconnect the account."
        ),
    }


# --------------------------------------------------
# BrowserStack browser information
# --------------------------------------------------

@router.get("/browsers")
async def browserstack_browsers():
    data = await _request("browsers.json")

    return data if isinstance(data, list) else data.get("browsers", [])


# --------------------------------------------------
# Build reports
# --------------------------------------------------

@router.get("/builds")
async def browserstack_builds(
    limit: int = Query(default=10, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    status: str | None = None,
):
    params: dict[str, Any] = {
        "limit": limit,
        "offset": offset,
    }

    if status in {"running", "done", "timeout", "failed"}:
        params["status"] = status

    data = await _request("builds.json", params=params)

    return data if isinstance(data, list) else data.get("builds", [])


@router.get("/builds/{build_id}")
async def browserstack_build_details(build_id: str):

    if (
        not build_id
        or len(build_id) > 200
        or any(
            ch not in
            "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_"
            for ch in build_id
        )
    ):
        raise HTTPException(
            status_code=400,
            detail="Invalid BrowserStack build ID.",
        )

    return await _request(f"builds/{build_id}.json")


# --------------------------------------------------
# In-page Selenium execution
# --------------------------------------------------

class SeleniumExecutionRequest(BaseModel):
    application_url: str = Field(min_length=8, max_length=2048)
    execution_mode: str = Field(pattern="^(browserstack|local)$")
    browser: str = Field(min_length=2, max_length=40)

    os: str = Field(default="Windows", max_length=80)
    os_version: str = Field(default="11", max_length=40)
    browser_version: str = Field(default="latest", max_length=40)

    build_name: str = Field(
        default="Thought Frameworks Regression",
        max_length=100,
    )

    session_name: str = Field(
        default="AI generated test case",
        max_length=100,
    )

    test_case_title: str = Field(min_length=2, max_length=200)
    test_steps: str = Field(min_length=5, max_length=12000)


# --------------------------------------------------
# Gemini AI test planning
# --------------------------------------------------

def _make_ai_plan(
    test_title: str,
    test_steps: str,
    page_html: str,
    completed: list[str],
) -> dict:

    from google import genai

    api_key = os.getenv("GEMINI_API_KEY", "").strip()

    if not api_key:
        raise HTTPException(
            status_code=503,
            detail="GEMINI_API_KEY is not configured for the Scenario service.",
        )

    client = genai.Client(api_key=api_key)

    model = os.getenv(
        "GEMINI_MODEL",
        "gemini-3.5-flash",
    ).strip()

    prompt = f'''
You are a QA browser automation planner working one screen at a time.
Plan only the next actions that can be done on the CURRENT page.

Return a JSON object only:
{{"actions": [...], "done": false, "blocked": ""}}

Allowed actions:

- navigate: {{"op":"navigate","url":"absolute http(s) URL"}}
- fill: {{"op":"fill","selector":"CSS selector","value":"literal test value"}}
- click: {{"op":"click","selector":"CSS selector"}}
- assert_text: {{"op":"assert_text","selector":"CSS selector","expected":"text expected to appear"}}
- assert_title: {{"op":"assert_title","expected":"expected title text"}}
- wait: {{"op":"wait","seconds":1}}

Rules:
- Use only valid CSS selectors supported by the supplied DOM (no :contains).
- Do not invent credentials or values.
- If you must log in only to reach the feature being tested, fill the values
  {{{{TEST_EMAIL}}}} and {{{{TEST_PASSWORD}}}} exactly as written, even if the test case
  contains sample credentials. The runner replaces them with a real test account.
- Use the test case's own credentials only when login itself is what is being tested.
- Stop the list after an action that changes the page; you will be shown the new page.
- Before acting, check the URL, title and visible text. Never repeat a completed
  action that already worked. If the expected result is already showing, return only
  the assertion for it (selector "body" is allowed) and set "done" to true.
- Set "done" to true only when these actions finish the test case, including
  at least one assertion that checks the expected result.
- If you cannot continue, return no actions and explain why in "blocked".

Test case: {test_title}

Test steps:
{test_steps}

Actions already completed:
{json.dumps(completed)}

Current page:
{page_html[:24000]}

Return JSON only.
'''

    response = client.models.generate_content(
        model=model,
        contents=prompt,
    )

    raw = (response.text or "").strip()

    raw = re.sub(
        r"^```(?:json)?\s*|\s*```$",
        "",
        raw,
        flags=re.I,
    )

    try:
        plan = json.loads(raw)

    except Exception as exc:
        raise HTTPException(
            status_code=502,
            detail="Gemini could not create a valid browser action plan.",
        ) from exc

    if not isinstance(plan, dict) or not isinstance(plan.get("actions"), list):
        raise HTTPException(
            status_code=502,
            detail="Gemini could not create a valid browser action plan.",
        )

    actions = plan["actions"]

    allowed = {
        "navigate",
        "fill",
        "click",
        "assert_text",
        "assert_title",
        "wait",
    }

    for item in actions:

        if not isinstance(item, dict) or item.get("op") not in allowed:
            raise HTTPException(
                status_code=422,
                detail="AI returned an unsupported browser action.",
            )

        if (
            item["op"] in {"fill", "click", "assert_text"}
            and not item.get("selector")
        ):
            raise HTTPException(
                status_code=422,
                detail="AI could not identify an element selector.",
            )

    return plan


# Lists what is on screen. Large sites have far too much raw HTML to send to Gemini.
PAGE_SNAPSHOT_JS = r"""
const unique = s => { try { return document.querySelectorAll(s).length === 1; } catch (e) { return false; } };
const selectorFor = el => {
  const tag = el.tagName.toLowerCase();
  if (el.id && unique('#' + CSS.escape(el.id))) return '#' + CSS.escape(el.id);
  for (const name of ['data-testid', 'name', 'aria-label', 'placeholder', 'title', 'href']) {
    const value = el.getAttribute(name);
    if (value && value.length < 120) {
      const s = tag + '[' + name + '="' + CSS.escape(value) + '"]';
      if (unique(s)) return s;
    }
  }
  const path = [];
  for (let node = el; node && node !== document.body; node = node.parentElement) {
    if (node !== el && node.id && unique('#' + CSS.escape(node.id))) {
      path.unshift('#' + CSS.escape(node.id));
      return path.join(' > ');
    }
    let n = 1;
    for (let x = node.previousElementSibling; x; x = x.previousElementSibling) if (x.tagName === node.tagName) n++;
    path.unshift(node.tagName.toLowerCase() + ':nth-of-type(' + n + ')');
  }
  return 'body > ' + path.join(' > ');
};
const visible = el => {
  const box = el.getBoundingClientRect();
  return box.width > 0 && box.height > 0 && box.bottom > 0 && box.top < window.innerHeight * 2
    && getComputedStyle(el).visibility !== 'hidden';
};
const query = 'input:not([type=hidden]), textarea, select, button, a[href], [role=button], [role=link], [role=tab], h1, h2, h3';
const controls = Array.from(document.querySelectorAll(query)).filter(visible).slice(0, 120).map(el => {
  const label = (el.getAttribute('aria-label') || el.getAttribute('placeholder') || el.innerText || el.textContent || '')
    .trim().replace(/\s+/g, ' ').slice(0, 80);
  const type = el.getAttribute('type') ? ' type=' + el.getAttribute('type') : '';
  return el.tagName.toLowerCase() + type + ' | ' + selectorFor(el) + ' | ' + label;
});
return {
  url: location.href,
  title: document.title,
  controls: controls,
  text: (document.body.innerText || '').slice(0, 4000)
};
"""


def _read_page(driver) -> str:
    """Wait for the screen to render, then return its HTML without styles or scripts."""
    from selenium.common.exceptions import TimeoutException
    from selenium.webdriver.support.ui import WebDriverWait

    time.sleep(1.5)
    try:
        WebDriverWait(driver, 10).until(lambda d: d.execute_script(
            "return document.readyState === 'complete' && "
            "!!document.querySelector('input, button, a, select, textarea')"
        ))
    except TimeoutException:
        pass

    snapshot = driver.execute_script(PAGE_SNAPSHOT_JS)
    return (
        f"URL: {snapshot['url']}\nTitle: {snapshot['title']}\n\n"
        "Visible controls (use these selectors exactly):\n"
        + "\n".join(snapshot["controls"])
        + "\n\nVisible text:\n"
        + snapshot["text"]
    )


# --------------------------------------------------
# Selenium test execution
# --------------------------------------------------

def _execute_selenium(
    payload: SeleniumExecutionRequest,
    credentials: dict | None,
) -> dict:

    from selenium import webdriver
    from selenium.webdriver.common.by import By
    from selenium.webdriver.support.ui import WebDriverWait
    from selenium.webdriver.support import expected_conditions as EC

    from selenium.webdriver.chrome.options import Options as ChromeOptions
    from selenium.webdriver.firefox.options import Options as FirefoxOptions
    from selenium.webdriver.edge.options import Options as EdgeOptions
    from selenium.webdriver.safari.options import Options as SafariOptions
    from selenium.webdriver.ie.options import Options as IEOptions

    browser = _normalise_browser(payload.browser)

    # Exact BrowserStack browserName values. Opera is not Chrome and IE is
    # not a fallback for Opera; never silently substitute one browser for another.
    browser_names = {
        "chrome": "Chrome",
        "firefox": "Firefox",
        "edge": "Edge",
        "safari": "Safari",
        "ie": "IE",
        "opera": "Opera",
        "chromefortesting": "chromefortesting",
    }
    browser_name = browser_names[browser]

    # BrowserStack runs Opera through its Chromium-compatible Selenium options.
    # Browser identity is explicitly set below to "Opera".
    option_classes = {
        "chrome": ChromeOptions,
        "firefox": FirefoxOptions,
        "edge": EdgeOptions,
        "safari": SafariOptions,
        "ie": IEOptions,
        "opera": ChromeOptions,
        "chromefortesting": ChromeOptions,
    }
    options = option_classes[browser]()

    driver = None
    step_results: list[dict] = []
    session_url = None

    try:

        if payload.execution_mode == "browserstack":

            if not credentials:
                raise HTTPException(
                    status_code=401,
                    detail="BrowserStack credentials are not configured.",
                )

            selected_os = payload.os.strip()
            selected_os_version = payload.os_version.strip()
            selected_browser_version = (payload.browser_version or "latest").strip()

            if not selected_os or not selected_os_version:
                raise HTTPException(
                    status_code=422,
                    detail="Select both an operating system and OS version.",
                )

            if browser == "safari":
                if selected_os.lower() not in {"os x", "mac", "macos"}:
                    raise HTTPException(
                        status_code=422,
                        detail="Safari requires OS X/macOS. Select OS X and a macOS version such as Sonoma or Sequoia.",
                    )
                selected_os = "OS X"

            if browser == "ie" and selected_os.lower() != "windows":
                raise HTTPException(
                    status_code=422,
                    detail="Internet Explorer requires Windows. Choose an IE-compatible Windows version from BrowserStack's available combinations.",
                )

            if browser != "safari" and selected_os.lower() == "os x":
                raise HTTPException(
                    status_code=422,
                    detail=f"{browser_name} is configured here for Windows. Select Windows and a supported version, or choose a supported combination from BrowserStack.",
                )

            # BrowserStack's live browser API is checked by the async endpoint
            # before this function runs. Use only the exact requested values.
            options.set_capability("browserName", browser_name)
            options.set_capability("browserVersion", selected_browser_version)

            bstack_options = {
                "os": selected_os,
                "osVersion": selected_os_version,
                "userName": credentials["username"],
                "accessKey": credentials["access_key"],
                "projectName": "Thought Frameworks",
                "buildName": payload.build_name,
                "sessionName": payload.session_name,
                "local": urlparse(payload.application_url).hostname in {"localhost", "127.0.0.1"},
            }
            options.set_capability("bstack:options", bstack_options)

            driver = webdriver.Remote(
                command_executor="https://hub.browserstack.com/wd/hub",
                options=options,
            )

        else:

            local_drivers = {
                "chrome": webdriver.Chrome,
                "firefox": webdriver.Firefox,
                "edge": webdriver.Edge,
            }
            if browser not in local_drivers:
                raise HTTPException(
                    status_code=422,
                    detail=(
                        "Local execution supports Chrome, Firefox and Edge. "
                        "Use BrowserStack Cloud for the other browser choices."
                    ),
                )
            driver = local_drivers[browser](options=options)

        # Open the target application.
        driver.get(payload.application_url)

        # Plan and run the test one screen at a time.
        completed: list[str] = []
        done = False

        for _ in range(8):

            plan = _make_ai_plan(
                payload.test_case_title,
                payload.test_steps,
                _read_page(driver),
                completed,
            )
            actions = plan["actions"]
            done = plan.get("done") is True

            if not actions and not done:
                raise ValueError(
                    "Could not continue: "
                    + str(plan.get("blocked") or "no matching element on this page.")
                )

            if len(completed) + len(actions) > 25:
                raise ValueError("Stopped after too many browser actions.")

            # Execute each generated Selenium action.
            for action in actions:

                op = action["op"]

                try:

                    if op == "navigate":

                        target = action.get("url", "")

                        if urlparse(target).scheme not in {"http", "https"}:
                            raise ValueError(
                                "Only http/https navigation is allowed."
                            )

                        driver.get(target)

                        detail = f"Opened {target}"

                    elif op == "fill":

                        element = WebDriverWait(
                            driver,
                            10,
                        ).until(
                            EC.presence_of_element_located(
                                (By.CSS_SELECTOR, action["selector"])
                            )
                        )

                        value = str(action.get("value", ""))

                        # The real test login stays here; Gemini only sees placeholders.
                        for placeholder, name in (
                            ("{{TEST_EMAIL}}", "TEST_LOGIN_EMAIL"),
                            ("{{TEST_PASSWORD}}", "TEST_LOGIN_PASSWORD"),
                        ):
                            if placeholder in value:
                                secret = os.getenv(name, "")
                                if not secret:
                                    raise ValueError(f"Add {name} to services/scenario/.env.")
                                value = value.replace(placeholder, secret)

                        element.clear()
                        element.send_keys(value)

                        detail = "Entered the supplied test value."

                    elif op == "click":

                        element = WebDriverWait(
                            driver,
                            10,
                        ).until(
                            EC.element_to_be_clickable(
                                (By.CSS_SELECTOR, action["selector"])
                            )
                        )

                        element.click()

                        detail = "Clicked the identified element."

                    elif op == "assert_text":

                        element = WebDriverWait(
                            driver,
                            10,
                        ).until(
                            EC.visibility_of_element_located(
                                (By.CSS_SELECTOR, action["selector"])
                            )
                        )

                        expected = str(action.get("expected", ""))

                        if expected.lower() not in element.text.lower():
                            raise AssertionError(
                                f"Expected text not found: {expected}"
                            )

                        detail = f"Verified visible text: {expected}"

                    elif op == "assert_title":

                        expected = str(action.get("expected", ""))

                        WebDriverWait(
                            driver,
                            10,
                        ).until(
                            lambda d: expected.lower() in d.title.lower()
                        )

                        detail = (
                            f"Verified page title contains: {expected}"
                        )

                    elif op == "wait":

                        time.sleep(
                            min(
                                max(float(action.get("seconds", 1)), 0),
                                5,
                            )
                        )

                        detail = "Wait completed."

                    else:
                        raise ValueError("Unsupported action.")

                    step_results.append({
                        "action": op,
                        "status": "passed",
                        "details": detail,
                    })

                except Exception as exc:

                    step_results.append({
                        "action": op,
                        "status": "failed",
                        "details": str(exc)[:500],
                    })

                    raise

                completed.append(json.dumps(action))

            if done:
                break

        if not done:
            raise ValueError("The test case was not finished within 8 screens.")

        if not any(item["action"].startswith("assert") for item in step_results):
            raise ValueError("Actions ran, but the expected result was never checked.")

        status = "passed"

        message = (
            f"All {len(step_results)} Selenium actions passed."
        )

    except HTTPException:
        raise

    except Exception as exc:

        status = "failed"
        message = str(exc)[:500]

        if driver and payload.execution_mode == "browserstack":

            try:
                driver.execute_script(
                    "browserstack_executor: "
                    + json.dumps({
                        "action": "setSessionStatus",
                        "arguments": {
                            "status": "failed",
                            "reason": message[:250],
                        },
                    })
                )

            except Exception:
                pass

    finally:

        if driver:

            if payload.execution_mode == "browserstack":

                try:

                    driver.execute_script(
                        "browserstack_executor: "
                        + json.dumps({
                            "action": "setSessionStatus",
                            "arguments": {
                                "status": (
                                    status
                                    if "status" in locals()
                                    else "failed"
                                ),
                                "reason": (
                                    "Thought Frameworks in-page Selenium execution"
                                ),
                            },
                        })
                    )

                    sid = getattr(driver, "session_id", None)

                    if sid:
                        session_url = (
                            "https://automate.browserstack.com/dashboard/v2/"
                            f"sessions/{sid}"
                        )

                except Exception:
                    pass

            try:
                driver.quit()
            except Exception:
                pass

    return {
        "status": (
            status if "status" in locals() else "failed"
        ),
        "message": (
            message if "message" in locals() else "Execution failed."
        ),
        "steps": step_results,
        "session_url": session_url,
    }


# --------------------------------------------------
# Execute test API
# --------------------------------------------------

# --------------------------------------------------
# Export execution results
# --------------------------------------------------

class ExportStep(BaseModel):
    action: str | None = None
    status: str | None = None
    details: str | None = None


class ExportResult(BaseModel):
    id: str = ""
    title: str = ""
    status: str = ""
    message: str | None = None
    session_url: str | None = None
    steps: list[ExportStep] = Field(default_factory=list)


class ExportRequest(BaseModel):
    application_url: str = ""
    environment: str = ""
    results: list[ExportResult] = Field(min_length=1)


EXPORT_HEADERS = [
    "Test Case ID", "Title", "Result", "Message", "Step", "Action",
    "Step Status", "Step Details", "Application URL", "Environment", "Session URL",
]


def _clean_cell(value) -> str:
    """Remove control characters and stop spreadsheet formula injection."""
    text = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", "", "" if value is None else str(value))
    return "'" + text if text.startswith(("=", "+", "-", "@", "\t", "\r")) else text


def _export_rows(report: ExportRequest) -> list[list[str]]:
    rows = []
    for result in report.results:
        # One row per step; a case that never reached a step still gets one row.
        for number, step in enumerate(result.steps or [ExportStep()], start=1):
            rows.append([_clean_cell(value) for value in [
                result.id, result.title, result.status.upper(), result.message,
                number if result.steps else "", step.action, step.status, step.details,
                report.application_url, report.environment, result.session_url,
            ]])
    return rows


def _export_pdf(report: ExportRequest) -> bytes:
    from xml.sax.saxutils import escape
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import getSampleStyleSheet
    from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table

    styles = getSampleStyleSheet()
    body = styles["BodyText"]

    def text(value, style=body):
        return Paragraph(escape(str(value or "")), style)

    passed = sum(1 for result in report.results if result.status == "passed")
    story = [
        text("BrowserStack Execution Report", styles["Title"]),
        text(f"Application: {report.application_url}"),
        text(f"Environment: {report.environment}"),
        text(f"Passed: {passed} of {len(report.results)}"),
    ]

    for result in report.results:
        story += [
            Spacer(1, 12),
            text(f"{result.id} - {result.title}", styles["Heading2"]),
            text(f"Result: {result.status.upper()}"),
            text(result.message),
        ]
        if result.session_url:
            story.append(text(f"Session: {result.session_url}"))
        if result.steps:
            table = [["#", "Action", "Status", "Details"]] + [
                [str(number), text(step.action), text(step.status), text(step.details)]
                for number, step in enumerate(result.steps, start=1)
            ]
            story += [Spacer(1, 6), Table(
                table, colWidths=[25, 75, 55, 300], repeatRows=1,
                style=[("GRID", (0, 0), (-1, -1), 0.4, colors.grey),
                       ("BACKGROUND", (0, 0), (-1, 0), colors.lightgrey),
                       ("VALIGN", (0, 0), (-1, -1), "TOP")],
            )]

    output = BytesIO()
    SimpleDocTemplate(output, pagesize=A4, leftMargin=40, rightMargin=40).build(story)
    return output.getvalue()


@router.post("/export/{file_format}")
def browserstack_export(file_format: str, report: ExportRequest):
    if file_format == "csv":
        buffer = StringIO(newline="")
        writer = csv.writer(buffer)
        writer.writerow(EXPORT_HEADERS)
        writer.writerows(_export_rows(report))
        content = buffer.getvalue().encode("utf-8-sig")
        media_type = "text/csv; charset=utf-8"

    elif file_format == "xlsx":
        from openpyxl import Workbook
        from openpyxl.styles import Alignment, Font

        workbook = Workbook()
        sheet = workbook.active
        sheet.title = "Execution Results"
        sheet.append(EXPORT_HEADERS)
        for row in _export_rows(report):
            sheet.append(row)
        for index, width in enumerate([16, 40, 10, 45, 6, 14, 12, 45, 30, 26, 40]):
            sheet.column_dimensions[chr(ord("A") + index)].width = width
        for row in sheet.iter_rows():
            for cell in row:
                cell.alignment = Alignment(vertical="top", wrap_text=True)
        for cell in sheet[1]:
            cell.font = Font(bold=True)
        sheet.freeze_panes = "A2"
        output = BytesIO()
        workbook.save(output)
        content = output.getvalue()
        media_type = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

    elif file_format == "pdf":
        content = _export_pdf(report)
        media_type = "application/pdf"

    else:
        raise HTTPException(status_code=400, detail="Export format must be xlsx, csv or pdf.")

    return Response(
        content,
        media_type=media_type,
        headers={"Content-Disposition": f'attachment; filename="browserstack-results.{file_format}"'},
    )


@router.post("/execute")
async def browserstack_execute(
    payload: SeleniumExecutionRequest,
):
    parsed = urlparse(payload.application_url)

    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        raise HTTPException(
            status_code=422,
            detail="Application URL must be a valid http:// or https:// URL.",
        )

    credentials = (
        _connection()
        if payload.execution_mode == "browserstack"
        else None
    )

    if payload.execution_mode == "browserstack":
        browser_key = _normalise_browser(payload.browser)
        browser_name = {
            "chrome": "Chrome",
            "firefox": "Firefox",
            "edge": "Edge",
            "safari": "Safari",
            "ie": "IE",
            "opera": "Opera",
            "chromefortesting": "chromefortesting",
        }[browser_key]

        requested_os = payload.os.strip()
        requested_os_version = payload.os_version.strip()
        if browser_key == "safari":
            requested_os = "OS X"

        available = await _request("browsers.json")
        if isinstance(available, dict):
            available = available.get("browsers", [])

        matches = [
            item for item in available
            if isinstance(item, dict)
            and _browserstack_combo_matches(
                item,
                browser_name,
                requested_os,
                requested_os_version,
                payload.browser_version,
            )
        ]

        if not matches:
            supported = []
            seen = set()
            for item in available if isinstance(available, list) else []:
                if not isinstance(item, dict):
                    continue
                item_browser = str(item.get("browser", item.get("browserName", ""))).strip()
                if item_browser.lower() != browser_name.lower():
                    continue
                pair = (
                    str(item.get("os", "")),
                    str(item.get("os_version", item.get("osVersion", ""))),
                )
                if pair not in seen and all(pair):
                    seen.add(pair)
                    supported.append({"os": pair[0], "os_version": pair[1]})

            raise HTTPException(
                status_code=422,
                detail={
                    "message": (
                        f"BrowserStack does not list {browser_name} on "
                        f"{requested_os} {requested_os_version} for this account."
                    ),
                    "available_environments_for_browser": supported[:40],
                    "hint": "Choose one of the returned OS/OS-version combinations. Use browser version 'latest' unless you need a specific version.",
                },
            )

    return _execute_selenium(payload, credentials)