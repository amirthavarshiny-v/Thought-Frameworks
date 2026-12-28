from __future__ import annotations

from fastapi import Request

from .config import Settings
from .services.generator import Generator
from .services.voice import Transcriber
from .storage import Store


def get_store(request: Request) -> Store:
    return request.app.state.store


def get_app_settings(request: Request) -> Settings:
    return request.app.state.settings


def get_gen(request: Request) -> Generator:
    return request.app.state.generator


def get_transcriber(request: Request) -> Transcriber:
    return request.app.state.transcriber
