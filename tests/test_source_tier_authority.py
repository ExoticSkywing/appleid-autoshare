from __future__ import annotations

import pytest
from app.models import InternalAccount
from app.services.store import RedisStore


def account(
    account_id: str,
    username: str,
    password: str = "pwd",
    synced: int = 100,
    features: list[str] | None = None,
    source_alias: str | None = None,
) -> InternalAccount:
    return InternalAccount(
        id=account_id,
        username=username,
        password=password,
        region="US",
        status="active",
        last_synced_at=synced,
        features=list(features if features is not None else []),
        source_alias=source_alias,
    )


@pytest.mark.asyncio
async def test_three_tier_source_authority_qingfeng_then_source_a_then_ikuuu(redis_client, settings) -> None:
    store = RedisStore(redis_client, settings)
    session_feedback = await store.create_session("session-feedback", now=100)

    # 第 1 优先级：清风（即使被反馈 login_failed，仍应排在 source_a 与 ikuuu 之前）
    qingfeng = account(
        "acc_qingfeng",
        "qingfeng@example.invalid",
        synced=100,
        features=["shadowrocket_purchased", "source_qingfeng"],
        source_alias="qingfeng",
    )
    # 第 2 优先级：AppStore.autos（即使无小火箭标签且也被反馈 login_failed，仍排在 ikuuu 之前）
    source_a = account(
        "acc_source_a",
        "source_a@example.invalid",
        synced=100,
        features=[],
        source_alias="source_a",
    )
    # 第 3 优先级：iKuuu（虽然带 shadowrocket_purchased 且时间最新，但固定垫底）
    ikuuu = account(
        "acc_ikuuu",
        "ikuuu@example.invalid",
        synced=300,
        features=["shadowrocket_purchased", "source_ikuuu"],
        source_alias="reserve_d",
    )

    for failed in (qingfeng, source_a):
        await store.mark_account_shown(session_feedback, failed.id, password=failed.password)
        assert await store.record_account_feedback(session_feedback, failed.id, "login_failed", now=101)

    await store.mark_account_shown(session_feedback, ikuuu.id, password=ikuuu.password)
    assert await store.record_account_feedback(session_feedback, ikuuu.id, "shadowrocket_available", now=101)

    # 验证全新会话下所有 intent 均严格按 qingfeng -> source_a -> ikuuu 出号
    for intent in ("target_app", "other_app", "expert"):
        session_new = await store.create_session(f"session-new-{intent}", now=102)
        first = await store.select_account_for_session(
            session_new, [ikuuu, source_a, qingfeng], intent=intent, now=103
        )
        assert first == qingfeng
        await store.mark_account_shown(session_new, first.id, password=first.password)

        second = await store.select_account_for_session(
            session_new, [ikuuu, source_a, qingfeng], intent=intent, now=104
        )
        assert second == source_a
        await store.mark_account_shown(session_new, second.id, password=second.password)

        third = await store.select_account_for_session(
            session_new, [ikuuu, source_a, qingfeng], intent=intent, now=105
        )
        assert third == ikuuu


@pytest.mark.asyncio
async def test_same_tier_accounts_respect_intent_specific_quality_ranking(redis_client, settings) -> None:
    store = RedisStore(redis_client, settings)
    session_fb = await store.create_session("session-same-tier-fb", now=100)

    unknown = account(
        "acc_q_unknown",
        "q-unknown@example.invalid",
        features=["shadowrocket_purchased", "source_qingfeng"],
        source_alias="qingfeng",
    )
    missing = account(
        "acc_q_missing",
        "q-missing@example.invalid",
        features=["shadowrocket_purchased", "source_qingfeng"],
        source_alias="qingfeng",
    )
    failed = account(
        "acc_q_failed",
        "q-failed@example.invalid",
        features=["shadowrocket_purchased", "source_qingfeng"],
        source_alias="qingfeng",
    )
    await store.mark_account_shown(session_fb, missing.id, password=missing.password)
    assert await store.record_account_feedback(session_fb, missing.id, "shadowrocket_missing", now=101)
    await store.mark_account_shown(session_fb, failed.id, password=failed.password)
    assert await store.record_account_feedback(session_fb, failed.id, "login_failed", now=101)

    # 小火箭通道内：未知 > 无小火箭 > 登录失败
    s_target = await store.create_session("same-tier-target", now=102)
    assert await store.select_account_for_session(
        s_target, [failed, missing, unknown], intent="target_app", now=103
    ) == unknown

    # 非小火箭通道内：已知可登录(shadowrocket_missing) > 未知 > 登录失败
    s_other = await store.create_session("same-tier-other", now=102)
    assert await store.select_account_for_session(
        s_other, [failed, unknown, missing], intent="other_app", now=103
    ) == missing
