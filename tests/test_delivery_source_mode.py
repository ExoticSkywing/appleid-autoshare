from __future__ import annotations

import pytest

from app.config import ConfigurationError
from app.models import InternalAccount
from app.services.store import RedisStore


def account(account_id: str, username: str) -> InternalAccount:
    return InternalAccount(
        id=account_id,
        username=username,
        password="synthetic-password",
        region="Unknown",
        last_synced_at=100,
        features=[],
    )


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("mode", "expected"),
    [
        (
            "all",
            {
                "a@example.invalid",
                "d@example.invalid",
                "q@example.invalid",
            },
        ),
        ("source_a_only", {"a@example.invalid"}),
        ("source_d_only", {"d@example.invalid"}),
        ("ikuuu_only", {"d@example.invalid"}),
        ("qingfeng_only", {"q@example.invalid"}),
        ("source_qingfeng_only", {"q@example.invalid"}),
    ],
)
async def test_delivery_source_mode_selects_only_configured_slices(redis_client, settings, mode, expected) -> None:
    # 即使旧配置开关仍开启，已逻辑下线的 appleauto、source_b 与 reserve_c 也绝不进入可用号池
    configured = settings.with_overrides(
        source_appleauto_enabled=True,
        source_appleauto_url="https://appleauto.example.invalid",
        source_appleauto_api_key="synthetic-key",
        source_c_enabled=True,
        source_c_url="https://reserve.example.invalid/private",
        source_c_cookie="opaque-synthetic-session",
        source_d_enabled=True,
        source_d_url="https://api.example.invalid/private",
        source_d_cookie="opaque-synthetic-session-d",
        source_d_referer="https://api.example.invalid/tutorial",
        source_qingfeng_enabled=True,
        source_qingfeng_url="https://feed.example.invalid/share/synthetic",
        source_qingfeng_referer="https://portal.example.invalid/",
        delivery_source_mode=mode,
    )
    store = RedisStore(redis_client, configured)
    await store.replace_source_slice("appleauto", 100, [account("acc_aa", "aa@example.invalid")])
    await store.replace_source_slice("source_a", 100, [account("acc_a", "a@example.invalid")])
    await store.replace_source_slice("source_b", 100, [account("acc_b", "b@example.invalid")])
    await store.replace_source_slice("reserve_c", 100, [account("acc_c", "c@example.invalid")])
    await store.replace_source_slice("reserve_d", 100, [account("acc_d", "d@example.invalid")])
    await store.replace_source_slice("qingfeng", 100, [account("acc_q", "q@example.invalid")])

    pool = await store.get_fresh_pool(now=100)

    assert pool is not None
    assert {item.username for item in pool.accounts} == expected


@pytest.mark.asyncio
async def test_source_a_only_never_falls_back_to_any_other_source(redis_client, settings) -> None:
    configured = settings.with_overrides(
        source_d_enabled=True,
        source_d_url="https://api.example.invalid/private",
        source_d_cookie="opaque-synthetic-session-d",
        source_d_referer="https://api.example.invalid/tutorial",
        source_qingfeng_enabled=True,
        source_qingfeng_url="https://feed.example.invalid/share/synthetic",
        source_qingfeng_referer="https://portal.example.invalid/",
        delivery_source_mode="source_a_only",
    )
    store = RedisStore(redis_client, configured)
    await store.replace_source_slice("reserve_d", 100, [account("acc_d", "d@example.invalid")])
    await store.replace_source_slice("qingfeng", 100, [account("acc_q", "q@example.invalid")])

    assert await store.get_fresh_pool(now=100) is None


@pytest.mark.asyncio
async def test_source_d_only_never_falls_back_to_any_other_source(redis_client, settings) -> None:
    configured = settings.with_overrides(
        source_d_enabled=True,
        source_d_url="https://api.example.invalid/private",
        source_d_cookie="opaque-synthetic-session-d",
        source_d_referer="https://api.example.invalid/tutorial",
        delivery_source_mode="source_d_only",
    )
    store = RedisStore(redis_client, configured)
    await store.replace_source_slice("source_a", 100, [account("acc_a", "a@example.invalid")])

    assert await store.get_fresh_pool(now=100) is None


@pytest.mark.asyncio
async def test_qingfeng_only_never_falls_back_to_any_other_source(redis_client, settings) -> None:
    configured = settings.with_overrides(
        source_qingfeng_enabled=True,
        source_qingfeng_url="https://feed.example.invalid/share/synthetic",
        source_qingfeng_referer="https://portal.example.invalid/",
        delivery_source_mode="qingfeng_only",
    )
    store = RedisStore(redis_client, configured)
    await store.replace_source_slice("source_a", 100, [account("acc_a", "a@example.invalid")])
    await store.replace_source_slice("reserve_d", 100, [account("acc_d", "d@example.invalid")])

    assert await store.get_fresh_pool(now=100) is None


def test_source_d_referer_must_share_endpoint_origin(settings) -> None:
    with pytest.raises(ConfigurationError, match="same origin"):
        settings.with_overrides(
            source_d_enabled=True,
            source_d_url="https://api.example.invalid/private",
            source_d_cookie="opaque-synthetic-session-d",
            source_d_referer="https://other.example.invalid/tutorial",
        )


def test_delivery_mode_validation(settings) -> None:
    for invalid_mode in ("client_supplied", "primary_only", "source_b_only", "reserve_only"):
        with pytest.raises(ConfigurationError, match="DELIVERY_SOURCE_MODE"):
            settings.with_overrides(delivery_source_mode=invalid_mode)
    with pytest.raises(ConfigurationError, match="SOURCE_A_ENABLED"):
        settings.with_overrides(delivery_source_mode="source_a_only", source_a_enabled=False)
    with pytest.raises(ConfigurationError, match="SOURCE_D_ENABLED"):
        settings.with_overrides(delivery_source_mode="source_d_only", source_d_enabled=False)
    with pytest.raises(ConfigurationError, match="SOURCE_QINGFENG_ENABLED"):
        settings.with_overrides(delivery_source_mode="qingfeng_only", source_qingfeng_enabled=False)


@pytest.mark.asyncio
async def test_disabling_source_a_allows_empty_url_and_single_qingfeng_pool(redis_client, settings) -> None:
    from app.api import _build_aggregator

    configured = settings.with_overrides(
        source_a_enabled=False,
        source_a_url="",
        source_a_interval_seconds=1,
        source_qingfeng_enabled=True,
        source_qingfeng_url="https://feed.example.invalid/",
        source_qingfeng_referer="https://feed.example.invalid/",
        delivery_source_mode="all",
        start_pollers=True,
    )
    store = RedisStore(redis_client, configured)
    await store.replace_source_slice("source_a", 100, [account("acc_a", "a@example.invalid")])
    await store.replace_source_slice("qingfeng", 100, [account("acc_q", "q@example.invalid")])

    pool = await store.get_fresh_pool(now=100)
    assert pool is not None
    assert [item.username for item in pool.accounts] == ["q@example.invalid"]

    aggregator = _build_aggregator(configured, store)
    assert [adapter.alias for adapter, _interval in aggregator.adapters] == ["qingfeng"]
