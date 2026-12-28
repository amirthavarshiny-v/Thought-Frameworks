
import os
import time

from dotenv import load_dotenv
from google import genai

load_dotenv(override=True)

MODEL = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")

MAX_RETRIES = 4
RETRY_DELAY = 2


def ask_gemini(prompt: str) -> str:
    api_key = os.getenv("GEMINI_API_KEY", "").strip()

    if not api_key:
        raise RuntimeError(
            "GEMINI_API_KEY is missing. Add it to the backend .env file."
        )

    client = genai.Client(api_key=api_key)

    for attempt in range(MAX_RETRIES):
        try:
            response = client.models.generate_content(
                model=MODEL,
                contents=prompt,
            )

            text = getattr(response, "text", None)

            if not text or not text.strip():
                raise RuntimeError("Gemini returned an empty response.")

            return text.strip()

        except Exception as error:
            error_message = str(error).lower()

            retryable = any(
                term in error_message
                for term in ["503", "unavailable", "429", "resource_exhausted",
                             "500", "502", "504", "internal"]
            )

            if not retryable or attempt == MAX_RETRIES - 1:
                raise RuntimeError(
                    f"Gemini request failed using {MODEL}: {error}"
                ) from error

            delay = RETRY_DELAY * (2 ** attempt)

            print(
                f"Gemini temporarily unavailable. "
                f"Retrying in {delay} seconds "
                f"({attempt + 1}/{MAX_RETRIES})..."
            )

            time.sleep(delay)

    raise RuntimeError("Gemini request failed after all retry attempts.")
