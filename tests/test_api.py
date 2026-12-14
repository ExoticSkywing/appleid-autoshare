from __future__ import annotations

import base64
import hashlib

import httpx
import pytest
from cryptography.hazmat.primitives import padding
from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes
from httpx import ASGITransport, AsyncClient

from app.adapters.ikuuu_source import IkuuuSourceAdapter
from app.adapters.json_source import JsonSourceAdapter
from app.adapters.qingfeng_aes import QingfengAesAdapter
from app.api import create_app
from app.models import InternalAccount
from app.services.aggregator import AccountAggregator
from app.services.store import RedisStore


async def seed_pool(store: RedisStore, now: int) -> None:
    item = InternalAccount(
        id="acc_opaque-test-id",
        username="person.one@example.invalid",
        password="synthetic-secret-one",
        region="US",
        status="active",
        last_synced_at=now,
        features=["shadowrocket_purchased"],
    )
    await store.replace_source_slice("source_a", now, [item])


@pytest.mark.asyncio
async def test_verify_ticket_reveal_and_replay_with_public_contract(redis_client, settings, monkeypatch) -> None:
    now = 1_800_000_000
    monkeypatch.setattr("app.api.time.time", lambda: now)
    store = RedisStore(redis_client, settings)
    await seed_pool(store, now)
    app = create_app(settings=settings, redis_client=redis_client, start_pollers=False)

    async with AsyncClient(transport=ASGITransport(app=app), base_url="https://testserver") as client:
        verify = await client.post(
            "/api/v2/session/verify",
            headers={"X-CSRF-Token": "1"},
            json={"token": "explicit-local-token"},
        )
        assert verify.status_code == 204
        cookie = verify.headers["set-cookie"]
        assert "HttpOnly" in cookie and "SameSite=strict" in cookie

        ticket_response = await client.post("/api/v2/reveal-ticket", headers={"X-CSRF-Token": "1"})
        assert ticket_response.status_code == 200
        ticket = ticket_response.json()["ticket"]

        reveal = await client.post(
            "/api/v2/accounts/reveal",
            headers={"X-CSRF-Token": "1"},
            json={"ticket": ticket},
        )
        assert reveal.status_code == 200
        payload = reveal.json()
        assert payload["total"] == 1
        assert payload["exhausted"] is False
        assert payload["purchase_link"] is None
        assert len(payload["accounts"]) == 1
        selected_id = payload["accounts"][0]["id"]
        session_digest = await store.session_digest_if_valid(
            client.cookies.get(settings.cookie_name)
        )
        assert session_digest is not None
        assert await redis_client.sismember(
            store._key("session-shown", session_digest), selected_id
        )
        assert set(payload["accounts"][0]) == {
            "id", "username", "password", "region", "status", "last_synced_at", "features"
        }
        serialized = reveal.text.lower()
        for forbidden in ("source", "url", "status_text", "last_check", "raw"):
            assert forbidden not in serialized

        replay = await client.post(
            "/api/v2/accounts/reveal",
            headers={"X-CSRF-Token": "1"},
            json={"ticket": ticket},
        )
        assert replay.status_code == 403
        assert replay.json() == {"error": {"code": "access_denied", "message": "请求无法完成"}}


@pytest.mark.asyncio
async def test_reveal_always_returns_configured_store_link(redis_client, settings, monkeypatch) -> None:
    now = 1_800_000_000
    monkeypatch.setattr("app.api.time.time", lambda: now)
    configured = settings.with_overrides(store_url="https://store.example.invalid/account")
    store = RedisStore(redis_client, configured)
    await seed_pool(store, now)
    app = create_app(settings=configured, redis_client=redis_client, start_pollers=False)

    async with AsyncClient(transport=ASGITransport(app=app), base_url="https://testserver") as client:
        assert (
            await client.post(
                "/api/v2/session/verify",
                headers={"X-CSRF-Token": "1"},
                json={"token": "explicit-local-token"},
            )
        ).status_code == 204
        ticket = (
            await client.post("/api/v2/reveal-ticket", headers={"X-CSRF-Token": "1"})
        ).json()["ticket"]
        reveal = await client.post(
            "/api/v2/accounts/reveal",
            headers={"X-CSRF-Token": "1"},
            json={"ticket": ticket},
        )
        assert reveal.status_code == 200
        assert reveal.json()["exhausted"] is False
        assert reveal.json()["purchase_link"] == "https://store.example.invalid/account"


@pytest.mark.asyncio
async def test_headers_default_deny_cors_no_v1_and_no_store(redis_client, settings) -> None:
    app = create_app(settings=settings, redis_client=redis_client, start_pollers=False)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="https://testserver") as client:
        response = await client.get("/")
        assert response.status_code == 200
        assert response.headers["cache-control"] == "no-store, max-age=0"
        assert response.headers["x-content-type-options"] == "nosniff"
        assert response.headers["referrer-policy"] == "no-referrer"
        assert response.headers["x-robots-tag"].startswith("noindex")
        assert "frame-ancestors 'none'" in response.headers["content-security-policy"]
        assert "access-control-allow-origin" not in response.headers
        assert (await client.get("/api/v1/accounts")).status_code == 404
        assert (await client.get("/docs")).status_code == 404


@pytest.mark.asyncio
async def test_readiness_and_reveal_fail_closed_when_pool_stale(redis_client, settings, monkeypatch) -> None:
    seeded_at = 1_800_000_000
    monkeypatch.setattr("app.api.time.time", lambda: seeded_at)
    stale_settings = settings.with_overrides(
        source_freshness_seconds=10,
        source_slice_ttl_seconds=60,
    )
    store = RedisStore(redis_client, stale_settings)
    await seed_pool(store, seeded_at)
    app = create_app(settings=stale_settings, redis_client=redis_client, start_pollers=False)

    async with AsyncClient(transport=ASGITransport(app=app), base_url="https://testserver") as client:
        assert (await client.get("/readyz")).status_code == 200
        await client.post(
            "/api/v2/session/verify",
            headers={"X-CSRF-Token": "1"},
            json={"token": "explicit-local-token"},
        )
        ticket = (await client.post("/api/v2/reveal-ticket", headers={"X-CSRF-Token": "1"})).json()["ticket"]

        monkeypatch.setattr("app.api.time.time", lambda: seeded_at + 15)
        monkeypatch.setattr("app.services.store.time.time", lambda: seeded_at + 15)
        assert (await client.get("/readyz")).status_code == 503
        reveal = await client.post(
            "/api/v2/accounts/reveal",
            headers={"X-CSRF-Token": "1"},
            json={"ticket": ticket},
        )
        assert reveal.status_code == 200
        assert reveal.json()["exhausted"] is True
        assert reveal.json()["accounts"] == []

        monkeypatch.setattr("app.api.time.time", lambda: seeded_at)
        monkeypatch.setattr("app.services.store.time.time", lambda: seeded_at)
        replay_after_recovery = await client.post(
            "/api/v2/accounts/reveal",
            headers={"X-CSRF-Token": "1"},
            json={"ticket": ticket},
        )
        assert replay_after_recovery.status_code == 403


@pytest.mark.asyncio
async def test_cross_site_origin_and_fetch_metadata_are_rejected(redis_client, settings) -> None:
    protected = settings.with_overrides(public_origin="https://share.example.invalid")
    app = create_app(settings=protected, redis_client=redis_client, start_pollers=False)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="https://testserver") as client:
        cross_origin = await client.post(
            "/api/v2/session/verify",
            headers={"X-CSRF-Token": "1", "Origin": "https://evil.example.invalid"},
            json={"token": "explicit-local-token"},
        )
        cross_site = await client.post(
            "/api/v2/session/verify",
            headers={
                "X-CSRF-Token": "1",
                "Origin": "https://share.example.invalid",
                "Sec-Fetch-Site": "cross-site",
            },
            json={"token": "explicit-local-token"},
        )
        same_origin = await client.post(
            "/api/v2/session/verify",
            headers={
                "X-CSRF-Token": "1",
                "Origin": "https://share.example.invalid",
                "Sec-Fetch-Site": "same-origin",
            },
            json={"token": "explicit-local-token"},
        )
        assert cross_origin.status_code == 403
        assert cross_site.status_code == 403
        assert same_origin.status_code == 204


@pytest.mark.asyncio
async def test_ticket_recovers_when_tls_proxy_drops_the_first_secure_cookie(redis_client, settings) -> None:
    protected = settings.with_overrides(
        public_origin="https://share.example.invalid",
        cookie_secure=True,
    )
    app = create_app(settings=protected, redis_client=redis_client, start_pollers=False)
    headers = {
        "X-CSRF-Token": "1",
        "Origin": "https://share.example.invalid",
        "Sec-Fetch-Site": "same-origin",
    }
    async with AsyncClient(
        transport=ASGITransport(app=app),
        base_url="http://upstream.internal",
    ) as client:
        verify = await client.post(
            "/api/v2/session/verify",
            headers={**headers, "X-Forwarded-Proto": "https"},
            json={"token": "explicit-local-token"},
        )
        assert verify.status_code == 204
        first_cookie = verify.headers.get("set-cookie", "")
        assert "Secure" in first_cookie and "HttpOnly" in first_cookie

        ticket = await client.post("/api/v2/reveal-ticket", headers=headers)
        assert ticket.status_code == 200
        replacement_cookie = ticket.headers.get("set-cookie", "")
        assert "Secure" in replacement_cookie and "HttpOnly" in replacement_cookie
        replacement_token = client.cookies.get(protected.cookie_name)
        assert replacement_token is not None

        client.cookies.set(
            protected.cookie_name,
            replacement_token,
            domain="upstream.internal",
            path="/",
        )
        next_ticket = await client.post("/api/v2/reveal-ticket", headers=headers)
        assert next_ticket.status_code == 200


@pytest.mark.asyncio
async def test_session_rate_limit_returns_generic_429(redis_client, settings, monkeypatch) -> None:
    limited = settings.with_overrides(rate_ticket_session_limit=1)
    now = 1_800_000_000
    monkeypatch.setattr("app.api.time.time", lambda: now)
    app = create_app(settings=limited, redis_client=redis_client, start_pollers=False)

    async with AsyncClient(transport=ASGITransport(app=app), base_url="https://testserver") as client:
        verify = await client.post(
            "/api/v2/session/verify",
            headers={"X-CSRF-Token": "1"},
            json={"token": "explicit-local-token"},
        )
        assert verify.status_code == 204

        first = await client.post("/api/v2/reveal-ticket", headers={"X-CSRF-Token": "1"})
        second = await client.post("/api/v2/reveal-ticket", headers={"X-CSRF-Token": "1"})
        assert first.status_code == 200
        assert second.status_code == 429
        assert second.json() == {"error": {"code": "rate_limited", "message": "请求过于频繁"}}


def _encrypt_qingfeng_password(password: str, seed: str) -> str:
    key = hashlib.sha256(seed.encode("ascii")).digest()
    padder = padding.PKCS7(128).padder()
    padded = padder.update(password.encode("utf-8")) + padder.finalize()
    encryptor = Cipher(algorithms.AES(key), modes.CBC(key[:16])).encryptor()
    return base64.b64encode(encryptor.update(padded) + encryptor.finalize()).decode("ascii")


@pytest.mark.asyncio
async def test_real_adapters_reveal_order_zero_source_leak_and_restart_404(
    redis_client, settings, monkeypatch
) -> None:
    now = 1_800_000_000
    monkeypatch.setattr("app.api.time.time", lambda: now)
    monkeypatch.setattr("app.services.aggregator.time.time", lambda: now)
    monkeypatch.setattr("app.services.store.time.time", lambda: now)

    configured = settings.with_overrides(
        source_qingfeng_enabled=True,
        source_qingfeng_url="https://feed.example.invalid/share/synthetic",
        source_qingfeng_referer="https://portal.example.invalid/",
        source_d_enabled=True,
        source_d_url="https://api.example.invalid/private",
        source_d_cookie="opaque-cookie",
        source_d_referer="https://api.example.invalid/tutorial",
        rate_ticket_ip_limit=20,
        rate_ticket_session_limit=20,
        rate_reveal_ip_limit=20,
        rate_reveal_session_limit=20,
    )
    store = RedisStore(redis_client, configured)
    seed = "0123456789abcdef0123456789abcdef"
    qingfeng_html = f"""
    <!doctype html><html><head><title>Shared</title></head><body>
      <div class="card"><div class="card-body">
        <p class="card-subtitle mb-2 text-muted">状态:
          <span class="badge bg-green">正常</span>
          <span class="badge bg-orange manual-unblock" hx-post="/share/unlock">点击解锁</span>
        </p>
        <p class="card-subtitle mb-2 text-muted">账号信息: 美区已解锁小火箭</p>
        <span data-account-value>q-user@example.invalid</span>
        <div class="password-row"><button data-clipboard-text="{_encrypt_qingfeng_password('pwd-qf', seed)}">复制</button></div>
      </div></div>
      <script>CryptoJS.SHA256("{seed}");</script>
    </body></html>
    """.encode()

    qingfeng_adapter = QingfengAesAdapter(
        alias="qingfeng",
        url="https://feed.example.invalid/share/synthetic",
        referer="https://portal.example.invalid/",
        timeout_seconds=2,
        max_response_bytes=100_000,
        transport=httpx.MockTransport(
            lambda _req: httpx.Response(200, headers={"content-type": "text/html"}, content=qingfeng_html)
        ),
    )
    source_a_adapter = JsonSourceAdapter(
        alias="source_a",
        url="https://primary.example.invalid/api",
        timeout_seconds=2,
        max_response_bytes=100_000,
        unhealthy_markers=("已锁定",),
        transport=httpx.MockTransport(
            lambda _req: httpx.Response(
                200,
                json={
                    "accounts": [
                        {
                            "username": "a-user@example.invalid",
                            "password": "pwd-a",
                            "region_display": "US",
                            "status": True,
                            "message": "正常",
                            "last_check_success": 1,
                        }
                    ]
                },
            )
        ),
    )
    ikuuu_adapter = IkuuuSourceAdapter(
        alias="reserve_d",
        url="https://api.example.invalid/private",
        cookie="opaque-cookie",
        referer="https://api.example.invalid/tutorial",
        timeout_seconds=2,
        max_response_bytes=100_000,
        unhealthy_markers=(),
        now=lambda: now,
        transport=httpx.MockTransport(
            lambda _req: httpx.Response(
                200,
                headers={"content-type": "application/json"},
                json={
                    "ret": 1,
                    "data": {
                        "ios_apple_id": "d-user@example.invalid",
                        "ios_apple_id_password": "pwd-d",
                        "expire_time": now + 600,
                    },
                },
            )
        ),
    )

    aggregator = AccountAggregator(store=store, adapters=[], id_secret=configured.id_hmac_secret)
    # 故意先写入 ikuuu 与 source_a，最后写入 qingfeng，验证选号顺序与写入时间无关
    assert await aggregator.poll_once(ikuuu_adapter) is True
    assert await aggregator.poll_once(source_a_adapter) is True
    assert await aggregator.poll_once(qingfeng_adapter) is True

    app = create_app(settings=configured, redis_client=redis_client, start_pollers=False)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="https://testserver") as client:
        verify = await client.post(
            "/api/v2/session/verify",
            headers={"X-CSRF-Token": "1"},
            json={"token": "explicit-local-token"},
        )
        assert verify.status_code == 204

        revealed_usernames: list[str] = []
        for _ in range(3):
            ticket = (
                await client.post("/api/v2/reveal-ticket", headers={"X-CSRF-Token": "1"})
            ).json()["ticket"]
            reveal = await client.post(
                "/api/v2/accounts/reveal",
                headers={"X-CSRF-Token": "1"},
                json={"ticket": ticket, "intent": "target_app"},
            )
            assert reveal.status_code == 200
            payload = reveal.json()
            assert payload["exhausted"] is False
            revealed_usernames.append(payload["accounts"][0]["username"])

            serialized = reveal.text.lower()
            for forbidden in ("source", "url", "status_text", "last_check", "raw", "appleauto", "qingfeng", "ikuuu"):
                assert forbidden not in serialized
            assert all(not feat.startswith("source_") for feat in payload["accounts"][0]["features"])

        assert revealed_usernames == [
            "q-user@example.invalid",
            "a-user@example.invalid",
            "d-user@example.invalid",
        ]

        # 确认第 4 次耗尽
        ticket = (await client.post("/api/v2/reveal-ticket", headers={"X-CSRF-Token": "1"})).json()["ticket"]
        exhausted_resp = await client.post(
            "/api/v2/accounts/reveal",
            headers={"X-CSRF-Token": "1"},
            json={"ticket": ticket, "intent": "target_app"},
        )
        assert exhausted_resp.status_code == 200
        assert exhausted_resp.json()["exhausted"] is True

        # 确认 /api/v2/accounts/restart 已被下线移除（返回 404）
        restart_resp = await client.post(
            "/api/v2/accounts/restart",
            headers={"X-CSRF-Token": "1"},
            json={"account_id": "acc_000000000000"},
        )
        assert restart_resp.status_code == 404


@pytest.mark.asyncio
async def test_register_guide_route_returns_html_with_security_headers(redis_client, settings) -> None:
    # 验证独立自注册教程页路由（含尾部斜杠兼容）可正常返回 200 HTML 与完整安全响应头
    app = create_app(settings=settings, redis_client=redis_client, start_pollers=False)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="https://testserver") as client:
        for path in ("/register-guide", "/register-guide/"):
            response = await client.get(path)
            assert response.status_code == 200
            assert response.headers["content-type"].startswith("text/html")
            assert response.headers["cache-control"] == "no-store, max-age=0"
            assert response.headers["x-content-type-options"] == "nosniff"
            csp = response.headers["content-security-policy"]
            assert "https://chatwoot.1yo.cc" in csp
            assert "wss://chatwoot.1yo.cc" in csp
            assert "手把手自注册美区 Apple ID 教程" in response.text
            assert "/assets/register-guide.js" in response.text

        # 验证新建全息卡包静态资产与拷贝的原版 3D 角色/SVG 蒙版路由均可正常访问并返回安全响应头
        for asset_path in (
            "/assets/holo-pack.css",
            "/assets/holo-pack.js",
            "/assets/assets/holo/characters/sparkle/body.webp",
            "/assets/assets/holo/characters/nova/joy.webp",
            "/assets/assets/holo/svg/glitter.svg",
            "/assets/assets/holo/svg/pouch-mask.svg",
        ):
            asset_resp = await client.get(asset_path)
            assert asset_resp.status_code == 200
            assert asset_resp.headers["x-content-type-options"] == "nosniff"


@pytest.mark.asyncio
async def test_public_origin_blocks_missing_origin_referer_and_legacy_preview_ip(redis_client, settings) -> None:
    # 验证配置 PUBLIC_ORIGIN 后，缺省来源、第三方来源、畸形 Origin 与旧测试 IP 均严格返回 403
    protected = settings.with_overrides(public_origin="https://share.example.invalid")
    app = create_app(settings=protected, redis_client=redis_client, start_pollers=False)

    async with AsyncClient(transport=ASGITransport(app=app), base_url="https://testserver") as client:
        # 1. 缺省 Origin 与 Referer 必须全部拦截 403（覆盖 /api/v2/* 核心读写路由）
        assert (await client.get("/api/v2/config", headers={"X-Requested-With": "XMLHttpRequest"})).status_code == 403
        assert (await client.get("/api/v2/challenge", headers={"X-Requested-With": "XMLHttpRequest"})).status_code == 403
        assert (
            await client.post(
                "/api/v2/session/verify",
                headers={"X-Requested-With": "XMLHttpRequest"},
                json={"token": "explicit-local-token"},
            )
        ).status_code == 403

        # 2. 旧硬编码预览 IP、Origin: null、带路径畸形 Origin 与跨站 Referer 均拒 403
        bad_header_cases = [
            {"X-Requested-With": "XMLHttpRequest", "Origin": "http://45.8.22.65:8501"},
            {"X-Requested-With": "XMLHttpRequest", "Origin": "https://appleid.1yo.cc"},
            {"X-Requested-With": "XMLHttpRequest", "Origin": "null"},
            {"X-Requested-With": "XMLHttpRequest", "Origin": "https://share.example.invalid/evil"},
            {"X-Requested-With": "XMLHttpRequest", "Referer": "https://evil.example.invalid/"},
            {
                "X-Requested-With": "XMLHttpRequest",
                "Origin": "https://share.example.invalid",
                "Referer": "https://evil.example.invalid/",
            },
        ]
        for bad_headers in bad_header_cases:
            assert (await client.get("/api/v2/challenge", headers=bad_headers)).status_code == 403
            assert (
                await client.post(
                    "/api/v2/session/verify",
                    headers=bad_headers,
                    json={"token": "explicit-local-token"},
                )
            ).status_code == 403

        # 3. 合法同源 Referer（无 Origin，模拟 fetch GET + referrerPolicy: same-origin）应正常返回 200
        good_get_headers = {
            "X-Requested-With": "fetch",
            "Referer": "https://share.example.invalid/register-guide?step=1",
            "Sec-Fetch-Site": "same-origin",
        }
        assert (await client.get("/api/v2/config", headers=good_get_headers)).status_code == 200
        assert (await client.get("/api/v2/challenge", headers=good_get_headers)).status_code == 200


@pytest.mark.asyncio
async def test_pow_full_flow_with_same_origin_and_cross_domain_pow_rejection(
    redis_client, settings, monkeypatch
) -> None:
    # 验证同源 PoW 获取 -> 求解 -> 会话建立 -> 拿票领号端到端链路，以及跨域名 PoW 伪造拦截
    import base64
    import hashlib
    import json

    from app.services.pow import PowVerifier

    now = 1_800_000_000
    monkeypatch.setattr("app.api.time.time", lambda: now)

    pow_settings = settings.with_overrides(
        turnstile_test_mode=False,
        verify_mode="pow",
        pow_max_number=200,
        public_origin="https://share.example.invalid",
    )
    store = RedisStore(redis_client, pow_settings)
    await seed_pool(store, now)
    app = create_app(settings=pow_settings, redis_client=redis_client, start_pollers=False)

    same_origin_get = {
        "X-Requested-With": "XMLHttpRequest",
        "Referer": "https://share.example.invalid/",
        "Sec-Fetch-Site": "same-origin",
    }
    same_origin_post = {
        "X-Requested-With": "XMLHttpRequest",
        "Origin": "https://share.example.invalid",
        "Referer": "https://share.example.invalid/",
        "Sec-Fetch-Site": "same-origin",
    }

    async with AsyncClient(transport=ASGITransport(app=app), base_url="https://testserver") as client:
        # 1. 同源获取 PoW 挑战
        challenge_resp = await client.get("/api/v2/challenge", headers=same_origin_get)
        assert challenge_resp.status_code == 200
        challenge = challenge_resp.json()
        assert "&ctx=" in challenge["salt"]

        # 2. 尝试用另一域名上下文签发的 PoW token 提交必须被拒 403
        forged_challenge = PowVerifier(pow_settings).create_challenge(origin="https://mirror.example.invalid")
        forged_num = next(
            n
            for n in range(forged_challenge["maxnumber"] + 1)
            if hashlib.sha256(f"{forged_challenge['salt']}{n}".encode()).hexdigest() == forged_challenge["challenge"]
        )
        forged_b64 = base64.b64encode(
            json.dumps(
                {
                    "algorithm": forged_challenge["algorithm"],
                    "challenge": forged_challenge["challenge"],
                    "number": forged_num,
                    "salt": forged_challenge["salt"],
                    "signature": forged_challenge["signature"],
                }
            ).encode()
        ).decode()
        forged_verify = await client.post(
            "/api/v2/session/verify",
            headers=same_origin_post,
            json={"token": forged_b64},
        )
        assert forged_verify.status_code == 403

        # 3. 求解同源挑战后完成验证 -> 取票 -> 领号
        solved_num = next(
            n
            for n in range(challenge["maxnumber"] + 1)
            if hashlib.sha256(f"{challenge['salt']}{n}".encode()).hexdigest() == challenge["challenge"]
        )
        valid_b64 = base64.b64encode(
            json.dumps(
                {
                    "algorithm": challenge["algorithm"],
                    "challenge": challenge["challenge"],
                    "number": solved_num,
                    "salt": challenge["salt"],
                    "signature": challenge["signature"],
                }
            ).encode()
        ).decode()
        verify_resp = await client.post(
            "/api/v2/session/verify",
            headers=same_origin_post,
            json={"token": valid_b64},
        )
        assert verify_resp.status_code == 204

        ticket = (await client.post("/api/v2/reveal-ticket", headers=same_origin_post)).json()["ticket"]
        reveal = await client.post(
            "/api/v2/accounts/reveal",
            headers=same_origin_post,
            json={"ticket": ticket, "intent": "target_app"},
        )
        assert reveal.status_code == 200
        assert reveal.json()["accounts"][0]["username"] == "person.one@example.invalid"
