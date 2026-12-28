from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from filelock import Timeout

from .config import Settings, get_settings
from .errors import DomainError
from .routers import dashboard, security, test_design, voice, prototypes
from .seed import ensure_seeded
from .services.generator import get_generator
from .services.voice import NullTranscriber
from .storage import Store


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or get_settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        store = Store(settings.data_dir, lock_timeout=settings.lock_timeout_seconds, mongo_uri=settings.mongo_uri, mongo_db=settings.mongo_db)
        await ensure_seeded(store, settings)
        app.state.settings = settings
        app.state.store = store
        app.state.generator = get_generator(settings)
        app.state.transcriber = NullTranscriber()
        yield

    app = FastAPI(title="Thought Frameworks API", version="1.0.0", lifespan=lifespan)

    # Figma plugin UI runs in a sandboxed iframe whose browser Origin is `null`.
    # A named-origin allowlist (for example https://www.figma.com) will not match it.
    # This app is intended to run on the user's loopback interface for local development,
    # so allow cross-origin requests without cookies/credentials for this local API.
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=False,
        allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type"],
    )

    @app.exception_handler(DomainError)
    async def domain_error(_: Request, exc: DomainError):
        return JSONResponse(status_code=exc.status_code, content={"detail": exc.detail})

    @app.exception_handler(Timeout)
    async def lock_timeout(_: Request, exc: Timeout):
        return JSONResponse(status_code=503, content={"detail": "Storage is busy, please retry"})

    for r in (dashboard.router, security.router, voice.router, test_design.router, prototypes.router):
        app.include_router(r, prefix="/api")

    @app.get("/api/health", tags=["meta"])
    async def health():
        return {"status": "ok"}

    return app


app = create_app()  # `uvicorn app.main:app`
