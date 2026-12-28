from __future__ import annotations

from datetime import datetime
from typing import Literal

from .base import ApiModel


class VoiceNote(ApiModel):
    id: str
    content_type: str
    size_bytes: int
    status: Literal["stored", "transcribed"]
    transcript: str | None = None
    created_at: datetime
