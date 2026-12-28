



"""BrowserStack account connection and Selenium execution reporting."""

import os
import json
import re
import time
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import httpx
from fastapi import APIRouter, HTTPException, Query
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
) -> list[dict]:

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
You are a QA browser automation planner.
Convert the test case into a JSON array only.

Allowed operations:

- navigate: {{"op":"navigate","url":"absolute http(s) URL"}}
- fill: {{"op":"fill","selector":"CSS selector","value":"literal test value"}}
- click: {{"op":"click","selector":"CSS selector"}}
- assert_text: {{"op":"assert_text","selector":"CSS selector","expected":"text expected to appear"}}
- assert_title: {{"op":"assert_title","expected":"expected title text"}}
- wait: {{"op":"wait","seconds":1}}

Use only selectors supported by the supplied DOM.
Do not invent credentials or values.
If a required element cannot be identified, return an empty array.
Maximum 25 actions.

Test case: {test_title}

Test steps:
{test_steps}

Current page DOM (truncated):
{page_html[:18000]}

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

    if not isinstance(plan, list) or not plan or len(plan) > 25:
        raise HTTPException(
            status_code=422,
            detail=(
                "AI could not identify executable browser actions. "
                "Add clearer steps."
            ),
        )

    allowed = {
        "navigate",
        "fill",
        "click",
        "assert_text",
        "assert_title",
        "wait",
    }

    for item in plan:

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
                "local": True,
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

        # Ask Gemini to create executable browser actions.
        plan = _make_ai_plan(
            payload.test_case_title,
            payload.test_steps,
            driver.page_source,
        )

        # Execute each generated Selenium action.
        for action in plan:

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

                    element.clear()
                    element.send_keys(str(action.get("value", "")))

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

                    import time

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
