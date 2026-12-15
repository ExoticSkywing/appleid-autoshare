from __future__ import annotations

import asyncio

import pytest

from app.adapters.base import AdapterFetchError, BaseAdapter
from app.models import CandidateAccount, InternalAccount
from app.security import public_account_id
from app.services.aggregator import AccountAggregator, deduplicate_accounts
from app.services.store import RedisStore


def account(username: str, password: str, synced: int) -> InternalAccount:
    return InternalAccount(
        id="acc_test",
        username=username,
        password=password,
        region="US",
        status="active",
        last_synced_at=synced,
        features=["shadowrocket_purchased"],
    )


def test_deduplicate_is_case_insensitive_and_prefers_freshest() -> None:
    older = account("Person.One@example.invalid", "synthetic-old", 100)
    newer = account("person.one@example.invalid", "synthetic-new", 101)
    other = account("person.two@example.invalid", "synthetic-other", 99)

    result = deduplicate_accounts([older, newer, other])

    assert [item.password for item in result] == ["synthetic-new", "synthetic-other"]


def test_deduplicate_prefers_newer_upstream_timestamp_over_later_relay_fetch() -> None:
    primary = account("same@example.invalid", "primary-new", 100)
    primary = primary.model_copy(update={"upstream_updated_at": 100})
    reserve = account("same@example.invalid", "reserve-old", 200)
    reserve = reserve.model_copy(update={"upstream_updated_at": 90})

    result = deduplicate_accounts([reserve, primary])

    assert [item.password for item in result] == ["primary-new"]


def test_public_id_is_stable_keyed_hmac_not_plain_username_hash() -> None:
    first = public_account_id("Person.One@example.invalid", "key-one")
    same = public_account_id("person.one@example.invalid", "key-one")
    other_key = public_account_id("person.one@example.invalid", "key-two")

    assert first == same
    assert first.startswith("acc_")
    assert first != other_key
    assert "person" not in first


@pytest.mark.asyncio
async def test_stale_source_is_excluded_and_pool_fails_closed(redis_client, settings) -> None:
    configured = settings.with_overrides(source_qingfeng_freshness_seconds=60)
    store = RedisStore(redis_client, configured)
    await store.replace_source_slice("source_a", 100, [account("fresh@example.invalid", "synthetic-fresh", 100)])
    await store.replace_source_slice("qingfeng", 39, [account("stale@example.invalid", "synthetic-stale", 39)])

    pool = await store.build_fresh_pool(("qingfeng", "source_a"), now=100)
    assert pool is not None
    assert [item.username for item in pool.accounts] == ["fresh@example.invalid"]

    assert await store.build_fresh_pool(("qingfeng", "source_a"), now=161) is None


@pytest.mark.asyncio
async def test_empty_refresh_does_not_replace_or_extend_source_slice(redis_client, settings) -> None:
    store = RedisStore(redis_client, settings)
    original = account("person@example.invalid", "synthetic-secret", 100)
    assert await store.replace_source_slice("source_a", 100, [original]) is True
    assert await store.replace_source_slice("source_a", 150, []) is False

    source = await store.get_fresh_source_slice("source_a", now=100)
    assert source is not None
    assert source.fetched_at == 100


@pytest.mark.asyncio
async def test_source_d_slice_is_capped_by_authoritative_expiry(redis_client, settings) -> None:
    configured = settings.with_overrides(source_d_freshness_seconds=300)
    store = RedisStore(redis_client, configured)
    item = account("reserve@example.invalid", "synthetic-secret", 100)
    assert await store.replace_source_slice(
        "reserve_d", 100, [item], source_valid_until=175
    ) is True
    source = await store.get_source_slice("reserve_d")
    assert source is not None
    assert source.valid_until == 175
    assert await store.get_fresh_source_slice("reserve_d", now=175) is None


def test_poll_delay_applies_jitter_and_respects_freshness_ceiling(redis_client, settings) -> None:
    configured = settings.with_overrides(
        source_qingfeng_freshness_seconds=90,
        upstream_timeout_seconds=8.0,
    )
    store = RedisStore(redis_client, configured)

    low_agg = AccountAggregator(
        store=store,
        adapters=[],
        id_secret="synthetic",
        jitter_uniform=lambda low, _high: low,
    )
    high_agg = AccountAggregator(
        store=store,
        adapters=[],
        id_secret="synthetic",
        jitter_uniform=lambda _low, high: high,
    )

    assert low_agg._compute_next_delay("qingfeng", 60, 0) == pytest.approx(51.0)
    assert high_agg._compute_next_delay("qingfeng", 60, 0) == pytest.approx(69.0)
    # 即使基准轮询接近 freshness，正向抖动也不会越过 freshness 安全上限导致切片空窗
    capped_delay = high_agg._compute_next_delay("qingfeng", 85, 0)
    assert capped_delay <= 81.0
    assert capped_delay < configured.source_qingfeng_freshness_seconds


@pytest.mark.asyncio
async def test_poll_loop_exponential_backoff_and_recovery(redis_client, settings, monkeypatch) -> None:
    store = RedisStore(redis_client, settings)

    class FlakyAdapter(BaseAdapter):
        def __init__(self) -> None:
            super().__init__(
                alias="qingfeng",
                url="https://feed.example.invalid/",
                timeout_seconds=2,
                max_response_bytes=1024,
                unhealthy_markers=(),
            )
            self.calls = 0

        async def fetch_accounts(self) -> list[CandidateAccount]:
            self.calls += 1
            if self.calls <= 4:
                raise AdapterFetchError("upstream_status")
            return [CandidateAccount(username="ok@example.invalid", password="synthetic-password")]

        def parse_response(self, body: bytes) -> list[CandidateAccount]:
            return []

    adapter = FlakyAdapter()
    aggregator = AccountAggregator(
        store=store,
        adapters=[(adapter, 60)],
        id_secret="synthetic",
        jitter_uniform=lambda _low, _high: 0.0,
    )

    recorded_timeouts: list[float] = []

    async def fake_wait_for(awaitable, timeout: float):
        # 立即关闭未等待协程避免测试告警，仅记录退避超时序列
        awaitable.close()
        recorded_timeouts.append(timeout)
        if len(recorded_timeouts) >= 5:
            aggregator._stopping.set()
            return True
        raise TimeoutError

    monkeypatch.setattr(asyncio, "wait_for", fake_wait_for)
    await aggregator._poll_loop(adapter, 60)

    assert recorded_timeouts == [60.0, 120.0, 240.0, 300.0, 60.0]
