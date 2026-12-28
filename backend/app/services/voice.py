from __future__ import annotations

import asyncio
from pathlib import Path
from typing import Protocol

from fastapi import UploadFile

from ..errors import DomainError

CHUNK = 1024 * 1024
_EXT = {
    "audio/webm": ".webm",
    "video/webm": ".webm",
    "audio/ogg": ".ogg",
    "audio/mpeg": ".mp3",
    "audio/mp4": ".m4a",
    "audio/wav": ".wav",
    "audio/x-wav": ".wav",
}


class PayloadTooLarge(DomainError):
    status_code = 413


class UnsupportedMedia(DomainError):
    status_code = 415


class Transcriber(Protocol):
    async def transcribe(self, path: Path, content_type: str) -> str | None: ...


class NullTranscriber:
    """No speech-to-text provider is configured: audio is stored, transcript stays empty."""

    async def transcribe(self, path: Path, content_type: str) -> str | None:
        return None


def base_content_type(upload: UploadFile) -> str:
    return (upload.content_type or "").split(";")[0].strip().lower()


def validate_content_type(ctype: str) -> str:
    if not (ctype.startswith("audio/") or ctype == "video/webm"):
        raise UnsupportedMedia(f"Unsupported media type {ctype or 'unknown'!r}; upload an audio recording")
    return _EXT.get(ctype, ".bin")


async def save_upload(upload: UploadFile, dest: Path, max_bytes: int) -> int:
    """Stream the upload to disk in chunks, aborting once it exceeds `max_bytes`."""
    size = 0
    dest.parent.mkdir(parents=True, exist_ok=True)
    try:
        with dest.open("wb") as fh:
            while chunk := await upload.read(CHUNK):
                size += len(chunk)
                if size > max_bytes:
                    raise PayloadTooLarge(f"Upload exceeds the {max_bytes // (1024 * 1024)} MB limit")
                await asyncio.to_thread(fh.write, chunk)
    except BaseException:
        dest.unlink(missing_ok=True)
        raise
    if size == 0:
        dest.unlink(missing_ok=True)
        raise DomainError("The uploaded recording is empty")
    return size
