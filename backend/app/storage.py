"""File-backed JSON storage coordinated with Filelock + Asyncio.

Each collection is one JSON file. A transaction:

1. takes an asyncio.Lock per collection (in-process ordering, no thread pile-ups),
2. takes a Filelock per collection (safe across threads *and* worker processes),
3. loads the files, runs the caller's function, and
4. writes back only collections that changed, atomically (temp file + os.replace).

Locks are always taken in sorted name order so two transactions can never deadlock.
The blocking work runs in a worker thread so the event loop stays responsive.
"""
from __future__ import annotations

import asyncio
import json
import os
import tempfile
import uuid
from contextlib import ExitStack
from pathlib import Path
from typing import Any, Callable, Sequence, TypeVar

from filelock import FileLock

try:
    from pymongo import MongoClient
except ImportError:  # JSON mode remains available without pymongo
    MongoClient = None

T = TypeVar("T")
Docs = dict[str, Any]


def new_id(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:8]}"


class Store:
    def __init__(self, data_dir: Path, lock_timeout: float = 10.0, mongo_uri: str | None = None, mongo_db: str = "thought_frameworks") -> None:
        self.mongo_client = None
        self.mongo_db = None
        if mongo_uri:
            if MongoClient is None:
                raise RuntimeError("pymongo is required when TF_MONGO_URI is configured")
            self.mongo_client = MongoClient(mongo_uri, serverSelectionTimeoutMS=5000)
            self.mongo_client.admin.command("ping")
            self.mongo_db = self.mongo_client[mongo_db]
        self.data_dir = Path(data_dir)
        self.lock_dir = self.data_dir / ".locks"
        self.lock_timeout = lock_timeout
        self.data_dir.mkdir(parents=True, exist_ok=True)
        self.lock_dir.mkdir(parents=True, exist_ok=True)
        self._async_locks: dict[str, asyncio.Lock] = {}

    # ------------------------------------------------------------------ paths
    def _path(self, name: str) -> Path:
        return self.data_dir / f"{name}.json"

    def _file_lock(self, name: str) -> FileLock:
        return FileLock(str(self.lock_dir / f"{name}.lock"), timeout=self.lock_timeout)

    def _async_lock(self, name: str) -> asyncio.Lock:
        # Created lazily so the lock binds to the running event loop.
        return self._async_locks.setdefault(name, asyncio.Lock())

    # ------------------------------------------------------------- sync core
    def _load(self, name: str) -> Any:
        with self._path(name).open("r", encoding="utf-8") as fh:
            return json.load(fh)

    def _save(self, name: str, data: Any) -> None:
        path = self._path(name)
        fd, tmp = tempfile.mkstemp(dir=self.data_dir, prefix=f".{name}.", suffix=".tmp")
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as fh:
                json.dump(data, fh, ensure_ascii=False, indent=2)
                fh.flush()
                os.fsync(fh.fileno())
            os.replace(tmp, path)
        except BaseException:
            Path(tmp).unlink(missing_ok=True)
            raise

    def _run_sync(self, names: Sequence[str], fn: Callable[[Docs], T], write: bool) -> T:
        ordered = sorted(set(names))
        if self.mongo_db is not None:
            docs: Docs = {}
            for name in ordered:
                record = self.mongo_db[name].find_one({"_id": "collection"})
                docs[name] = record.get("payload", []) if record else []
            before = {n: json.dumps(d, sort_keys=True, default=str) for n, d in docs.items()}
            result = fn(docs)
            if write:
                for name in ordered:
                    if json.dumps(docs[name], sort_keys=True, default=str) != before[name]:
                        self.mongo_db[name].replace_one({"_id": "collection"}, {"_id": "collection", "payload": docs[name]}, upsert=True)
            return result
        with ExitStack() as stack:
            for name in ordered:
                stack.enter_context(self._file_lock(name))
            docs = {n: self._load(n) for n in ordered}
            before = {n: json.dumps(d, sort_keys=True) for n, d in docs.items()}
            result = fn(docs)
            if write:
                for n in ordered:
                    if json.dumps(docs[n], sort_keys=True) != before[n]:
                        self._save(n, docs[n])
            return result

    def ensure_sync(self, name: str, factory: Callable[[], Any]) -> bool:
        """Create a collection only when it does not already exist."""
        if self.mongo_db is not None:
            collection = self.mongo_db[name]
            if collection.find_one({"_id": "collection"}):
                return False
            collection.insert_one({"_id": "collection", "payload": factory()})
            return True
        with self._file_lock(name):
            if self._path(name).exists():
                return False
            self._save(name, factory())
            return True

    # ------------------------------------------------------------- async API
    async def run(self, names: Sequence[str], fn: Callable[[Docs], T], *, write: bool = True) -> T:
        """Run `fn(docs)` atomically over the named collections.

        `fn` is synchronous and may mutate `docs` in place; raising aborts the
        transaction without writing anything.
        """
        ordered = sorted(set(names))
        locks = [self._async_lock(n) for n in ordered]
        for lock in locks:
            await lock.acquire()
        try:
            return await asyncio.to_thread(self._run_sync, ordered, fn, write)
        finally:
            for lock in reversed(locks):
                lock.release()

    async def read(self, names: Sequence[str], fn: Callable[[Docs], T]) -> T:
        return await self.run(names, fn, write=False)

    async def ensure(self, name: str, factory: Callable[[], Any]) -> bool:
        return await asyncio.to_thread(self.ensure_sync, name, factory)
