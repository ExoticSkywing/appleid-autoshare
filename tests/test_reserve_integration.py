from __future__ import annotations

import pytest

from app.api import _build_aggregator
from app.config import ConfigurationError, Settings
from app.models import InternalAccount
from app.services.store import RedisStore


def account(username: str, synced: int) -> InternalAccount:
    return InternalAccount(
        id=f"acc_{synced}",
        username=username,
        password="synthetic-password",
        region="Unknown",
        last_synced_at=synced,
        features=[],
        upstream_updated_at=synced,
    )


def test_retired_source_settings_are_ignored_without_validation_errors(settings: Settings) -> None:
    # 即使环境中仍保留已下线源的配置与必填缺失状态，也不得阻塞系统启动
    configured = settings.with_overrides(
        start_pollers=True,
        source_a_url="https://primary.example.invalid/api",
        source_b_url="",
        source_b_interval_seconds=1,
        source_c_enabled=True,
        source_c_url="",
        source_c_cookie="",
        source_c_sample_count=99,
        source_c_timezone="Invalid/Timezone",
        source_appleauto_enabled=True,
        source_appleauto_url="",
        source_appleauto_api_key="",
    )
    assert configured.source_a_url == "https://primary.example.invalid/api"


def test_builder_registers_only_three_retained_tiers(settings: Settings) -> None:
    disabled = _build_aggregator(settings, store=None)  # type: ignore[arg-type]
    assert [adapter.alias for adapter, _ in disabled.adapters] == ["source_a"]

    # 即便历史配置启用了已下线的 appleauto 与 reserve_c，也不会被装配进轮询器
    with_retired = settings.with_overrides(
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
    )
    all_sources = _build_aggregator(with_retired, store=None)  # type: ignore[arg-type]
    assert [adapter.alias for adapter, _ in all_sources.adapters] == [
        "qingfeng",
        "source_a",
        "reserve_d",
    ]


def test_qingfeng_disabled_by_default_and_fail_fast_when_enabled(settings: Settings) -> None:
    assert settings.source_qingfeng_enabled is False
    settings.with_overrides(
        source_qingfeng_enabled=False,
        source_qingfeng_url="",
        source_qingfeng_referer="",
    )
    with pytest.raises(ConfigurationError, match="SOURCE_QINGFENG_URL"):
        settings.with_overrides(
            source_qingfeng_enabled=True,
            source_qingfeng_referer="https://portal.example.invalid/",
        )
    with pytest.raises(ConfigurationError, match="SOURCE_QINGFENG_REFERER"):
        settings.with_overrides(
            source_qingfeng_enabled=True,
            source_qingfeng_url="https://feed.example.invalid/share/synthetic",
        )


def test_qingfeng_settings_repr_redacts_url_and_referer(settings: Settings) -> None:
    url = "https://feed.example.invalid/share/synthetic"
    referer = "https://portal.example.invalid/"
    configured = settings.with_overrides(
        source_qingfeng_enabled=True,
        source_qingfeng_url=url,
        source_qingfeng_referer=referer,
    )
    rendered = repr(configured)
    assert url not in rendered
    assert referer not in rendered


@pytest.mark.asyncio
async def test_qingfeng_slice_has_independent_freshness_and_ttl(redis_client, settings) -> None:
    configured = settings.with_overrides(
        source_qingfeng_enabled=True,
        source_qingfeng_url="https://feed.example.invalid/share/synthetic",
        source_qingfeng_referer="https://portal.example.invalid/",
        source_qingfeng_freshness_seconds=90,
        source_qingfeng_slice_ttl_seconds=180,
    )
    store = RedisStore(redis_client, configured)
    await store.replace_source_slice("qingfeng", 100, [account("q@example.invalid", 100)])
    raw_ttl = await redis_client.ttl(f"{configured.redis_prefix}:source:qingfeng")
    assert 0 < raw_ttl <= 180
    assert await store.get_fresh_source_slice("qingfeng", now=189) is not None
    assert await store.get_fresh_source_slice("qingfeng", now=190) is None
