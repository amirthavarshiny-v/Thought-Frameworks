import asyncio
import json
from concurrent.futures import ThreadPoolExecutor

import pytest

from app.storage import Store


def make(tmp_path):
    s = Store(tmp_path)
    s.ensure_sync("counter", lambda: {"n": 0})
    return s


def test_concurrent_async_transactions_do_not_lose_updates(tmp_path):
    store = make(tmp_path)

    def bump(d):
        d["counter"]["n"] += 1

    async def main():
        await asyncio.gather(*(store.run(["counter"], bump) for _ in range(40)))

    asyncio.run(main())
    assert json.loads((tmp_path / "counter.json").read_text())["n"] == 40


def test_independent_store_instances_across_threads_are_serialised_by_filelock(tmp_path):
    """Simulates several worker processes: separate Store objects, separate event loops."""
    make(tmp_path)

    def worker(_):
        store = Store(tmp_path)  # own asyncio locks; only the file lock is shared

        def bump(d):
            d["counter"]["n"] += 1

        async def go():
            for _ in range(10):
                await store.run(["counter"], bump)

        asyncio.run(go())

    with ThreadPoolExecutor(max_workers=6) as pool:
        list(pool.map(worker, range(6)))
    assert json.loads((tmp_path / "counter.json").read_text())["n"] == 60


def test_failed_transaction_writes_nothing(tmp_path):
    store = make(tmp_path)

    def boom(d):
        d["counter"]["n"] = 999
        raise RuntimeError("abort")

    with pytest.raises(RuntimeError):
        asyncio.run(store.run(["counter"], boom))
    assert json.loads((tmp_path / "counter.json").read_text())["n"] == 0
    assert not list(tmp_path.glob(".*.tmp"))  # no temp files left


def test_multi_collection_transaction_and_ensure_is_idempotent(tmp_path):
    store = make(tmp_path)
    store.ensure_sync("other", lambda: [])
    assert store.ensure_sync("other", lambda: ["should not overwrite"]) is False

    def both(d):
        d["counter"]["n"] += 1
        d["other"].append("x")

    asyncio.run(store.run(["other", "counter"], both))
    assert json.loads((tmp_path / "other.json").read_text()) == ["x"]


def test_concurrent_id_allocation_is_unique(client):
    """Parallel creates must never hand out the same TS-### id."""
    from concurrent.futures import ThreadPoolExecutor

    def make_one(i):
        return client.post("/api/test-design/scenarios", json={"title": f"S{i}", "requirementId": "REQ-101"}).json()["id"]

    with ThreadPoolExecutor(max_workers=8) as pool:
        ids = list(pool.map(make_one, range(24)))
    assert len(set(ids)) == 24
