from __future__ import annotations

import asyncio
import base64
import hashlib
import hmac as stdlib_hmac
import json
import logging
import socket
from pathlib import Path
from urllib.parse import parse_qs, urlparse

import httpx
import pytest
from cryptography.hazmat.primitives import padding
from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes

from app.adapters.qingfeng_aes import (
    DEFAULT_WOOZ_HMAC_KEY,
    QingfengAesAdapter,
    QingfengSourceError,
    _SBOX,
    decrypt_cryptojs_aes_ecb,
)
from app.services.aggregator import AccountAggregator

FIXTURES = Path(__file__).parent / "fixtures" / "qingfeng_aes"
URL = "https://feed.example.invalid/share/synthetic"
REFERER = "https://portal.example.invalid/"
SEED = "0123456789abcdef0123456789abcdef"


def encrypt(password: str, *, seed: str = SEED) -> str:
    key = hashlib.sha256(seed.encode("ascii")).digest()
    padder = padding.PKCS7(128).padder()
    padded = padder.update(password.encode("utf-8")) + padder.finalize()
    encryptor = Cipher(algorithms.AES(key), modes.CBC(key[:16])).encryptor()
    encrypted = encryptor.update(padded) + encryptor.finalize()
    return base64.b64encode(encrypted).decode("ascii")


def html(*cards: str, script: str | None = None) -> bytes:
    seed_script = script or f'<script>const key = CryptoJS.SHA256("{SEED}");</script>'
    return (
        "<!doctype html><html><head><title>Shared accounts</title></head>"
        f"<body><main data-shared-accounts>{''.join(cards)}</main>{seed_script}</body></html>"
    ).encode()


def card(
    username: str,
    password: str,
    *,
    status: str = "状态: 正常",
    purchased: str = "美区已解锁小火箭",
    extra_class: str = "is-ready",
) -> str:
    return f"""
    <article data-account-card>
      <span class="account-status {extra_class}">{status}</span>
      <span class="purchase-status">{purchased}</span>
      <div class="account-row"><span class="label">Apple ID</span><span data-account-value>{username}</span></div>
      <div class="password-row"><span class="label">密码</span><button data-clipboard-text="{password}">复制</button></div>
    </article>
    """


def adapter(transport: httpx.AsyncBaseTransport | None = None) -> QingfengAesAdapter:
    return QingfengAesAdapter(
        alias="qingfeng",
        url=URL,
        referer=REFERER,
        timeout_seconds=2,
        max_response_bytes=50_000,
        transport=transport,
    )


def packed_script(seed: str = SEED) -> str:
    return (
        "<script>eval(function(p,a,c,k,e,d){e=function(c){return c.toString(a)};"
        "while(c--)if(k[c])p=p.replace(new RegExp('\\\\b'+e(c)+'\\\\b','g'),k[c]);return p}"
        f"(\"CryptoJS.SHA256('0')\",36,1,\"{seed}\".split(\"|\"),0,{{}}))</script>"
    )


@pytest.mark.asyncio
async def test_request_uses_exact_referer_and_fixed_generic_browser_headers() -> None:
    async def handler(request: httpx.Request) -> httpx.Response:
        assert str(request.url) == URL
        assert request.headers["referer"] == REFERER
        assert request.headers["accept"].startswith("text/html")
        assert request.headers["accept-language"] == "en-US,en;q=0.9"
        assert "Mozilla/5.0" in request.headers["user-agent"]
        rendered = "\n".join(f"{key}: {value}" for key, value in request.headers.items()).lower()
        assert "qingfeng" not in rendered
        assert "dabao" not in rendered
        return httpx.Response(
            200,
            headers={"content-type": "text/html; charset=utf-8"},
            content=html(card("valid@example.invalid", encrypt("synthetic-password"))),
        )

    records = await adapter(httpx.MockTransport(handler)).fetch_accounts()
    assert [(item.username, item.password) for item in records] == [
        ("valid@example.invalid", "synthetic-password")
    ]
    assert records[0].features == ("shadowrocket_purchased", "source_qingfeng")


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("response", "reason"),
    [
        (httpx.Response(403, text="synthetic domain limit"), "referer_rejected"),
        (httpx.Response(302, headers={"location": "https://redirect.example.invalid/"}), "network_failed"),
        (httpx.Response(200, headers={"content-type": "application/json"}, content=b"{}"), "markup_drift"),
        (httpx.Response(200, headers={"content-type": "text/html"}, content=b"<html><title>Checking your browser</title></html>"), "challenge_returned"),
    ],
)
async def test_fetch_failures_are_fixed_classifications(response: httpx.Response, reason: str) -> None:
    async def handler(_request: httpx.Request) -> httpx.Response:
        return response

    with pytest.raises(QingfengSourceError) as caught:
        await adapter(httpx.MockTransport(handler)).fetch_accounts()
    assert caught.value.reason == reason


def test_direct_seed_status_purchase_filtering_and_same_card_pairing() -> None:
    body = html(
        card("first@example.invalid", encrypt("synthetic-first")),
        card("locked@example.invalid", encrypt("synthetic-locked"), status="状态: 异常", extra_class=""),
        card("not-purchased@example.invalid", encrypt("synthetic-unpurchased"), purchased="普通账号"),
        card("second@example.invalid", encrypt("synthetic-second")),
    )
    records = adapter().parse_response(body)
    assert [(item.username, item.password) for item in records] == [
        ("first@example.invalid", "synthetic-first"),
        ("second@example.invalid", "synthetic-second"),
    ]


def custom_packed_script(seed: str = SEED) -> str:
    payload = f"CryptoJS.SHA256('{seed}')".encode("utf-8")
    alphabet = "0123456789abcdefghijklmnopqrstuvwxyz|ABCDEFGHIJKLMNOPQRSTUVWXYZ"
    radix = 36
    separator = alphabet[radix]
    encoded = separator.join(_base36(byte) for byte in payload)
    return (
        "<script>eval(function(h,u,n,t,e,r){return h}"
        f"(\"{encoded}\",0,\"{alphabet}\",0,{radix},0));</script>"
    )


def _base36(value: int) -> str:
    alphabet = "0123456789abcdefghijklmnopqrstuvwxyz"
    if value == 0:
        return "0"
    result = ""
    while value:
        value, remainder = divmod(value, 36)
        result = alphabet[remainder] + result
    return result


def test_packed_seed_variants_are_safely_unpacked() -> None:
    for script in (packed_script(), custom_packed_script()):
        records = adapter().parse_response(
            html(card("packed@example.invalid", encrypt("synthetic-packed")), script=script)
        )
        assert records[0].password == "synthetic-packed"


def test_conflicting_status_negative_purchase_and_cross_card_pairing_fail_closed() -> None:
    ambiguous = f"""
    <article data-account-card>
      <span class="account-status is-ready">状态: 正常</span>
      <span class="account-status">状态: 异常</span>
      <span class="purchase-status">美区已解锁小火箭</span>
      <span data-account-value>conflict@example.invalid</span>
      <div class="password-row"><button data-clipboard-text="{encrypt('synthetic-conflict')}">复制</button></div>
    </article>
    """
    negative_purchase = card(
        "negative@example.invalid",
        encrypt("synthetic-negative"),
        purchased="Shadowrocket 未购买",
    )
    nested = f"""
    <div class="card">
      <article data-account-card>
        <span class="account-status is-ready">状态: 正常</span>
        <span class="purchase-status">美区已解锁小火箭</span>
        <span data-account-value>cross@example.invalid</span>
      </article>
      <article data-account-card>
        <span class="account-status is-ready">状态: 正常</span>
        <span class="purchase-status">美区已解锁小火箭</span>
        <div class="password-row"><button data-clipboard-text="{encrypt('synthetic-cross')}">复制</button></div>
      </article>
    </div>
    """
    with pytest.raises(QingfengSourceError, match="decrypt_failed"):
        adapter().parse_response(html(ambiguous, negative_purchase, nested))


def test_multiple_distinct_seed_candidates_fail_closed() -> None:
    other_seed = "fedcba9876543210fedcba9876543210"
    script = (
        f'<script>CryptoJS.SHA256("{SEED}"); CryptoJS.SHA256("{other_seed}");</script>'
    )
    with pytest.raises(QingfengSourceError) as caught:
        adapter().parse_response(
            html(card("ambiguous@example.invalid", encrypt("synthetic")), script=script)
        )
    assert caught.value.reason == "seed_ambiguous"


def test_direct_seed_decrypts_synthetic_ciphertext() -> None:
    records = adapter().parse_response(
        html(
            card("packed@example.invalid", encrypt("synthetic-packed")),
        )
    )
    assert records[0].password == "synthetic-packed"


@pytest.mark.parametrize(
    ("body", "reason"),
    [
        (b"<html><main data-shared-accounts></main></html>", "referer_rejected"),
        (html(script=f'<script>CryptoJS.SHA256("{SEED}")</script>'), "markup_drift"),
        (html(card("bad@example.invalid", encrypt("synthetic")), script="<script>eval(alert(document.cookie))</script>"), "seed_missing"),
        (html(card("bad@example.invalid", encrypt("synthetic")), script="<script>eval(function(p,a,c,k,e,d){fetch('https://evil.example.invalid')}())</script>"), "unsafe_packer"),
    ],
)
def test_structural_seed_and_malicious_html_fail_closed(body: bytes, reason: str) -> None:
    with pytest.raises(QingfengSourceError) as caught:
        adapter().parse_response(body)
    assert caught.value.reason == reason


def test_bad_base64_padding_and_utf8_drop_only_the_bad_cards() -> None:
    key = hashlib.sha256(SEED.encode("ascii")).digest()
    encryptor = Cipher(algorithms.AES(key), modes.CBC(key[:16])).encryptor()
    invalid_utf8_padded = b"\xff" + bytes([15]) * 15
    invalid_utf8 = base64.b64encode(encryptor.update(invalid_utf8_padded) + encryptor.finalize()).decode()
    body = html(
        card("good@example.invalid", encrypt("synthetic-good")),
        card("base64@example.invalid", "not strict base64!"),
        card("padding@example.invalid", base64.b64encode(bytes(16)).decode()),
        card("utf8@example.invalid", invalid_utf8),
    )
    records = adapter().parse_response(body)
    assert [(item.username, item.password) for item in records] == [
        ("good@example.invalid", "synthetic-good")
    ]


@pytest.mark.asyncio
async def test_all_bad_cards_do_not_replace_or_renew_existing_slice() -> None:
    async def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            headers={"content-type": "text/html"},
            content=html(card("bad@example.invalid", "%%%")),
        )

    class Store:
        async def replace_source_slice(self, *args, **kwargs):
            raise AssertionError("failed poll must not write")

    aggregator = AccountAggregator(store=Store(), adapters=[], id_secret="synthetic")  # type: ignore[arg-type]
    assert await aggregator.poll_once(adapter(httpx.MockTransport(handler))) is False


def test_adapter_requires_https_credential_free_urls_but_allows_explicit_cross_origin_referer() -> None:
    adapter()
    cases = [
        ("http://feed.example.invalid/share", REFERER),
        ("https://user:pass@feed.example.invalid/share", REFERER),
        (URL, "http://portal.example.invalid/"),
        (URL, "https://user:pass@portal.example.invalid/"),
    ]
    for url, referer in cases:
        with pytest.raises(ValueError, match="invalid qingfeng source"):
            QingfengAesAdapter(
                alias="qingfeng",
                url=url,
                referer=referer,
                timeout_seconds=2,
                max_response_bytes=50_000,
            )


def test_repr_and_logs_do_not_disclose_url_referer_or_credentials(caplog: pytest.LogCaptureFixture) -> None:
    configured = adapter()
    assert "example.invalid" not in repr(configured)
    secret = "synthetic-never-log-password"
    with caplog.at_level(logging.INFO):
        with pytest.raises(QingfengSourceError):
            configured.parse_response(html(card("secret@example.invalid", encrypt(secret)), script="<script></script>"))
    rendered = caplog.text
    assert "example.invalid" not in rendered
    assert secret not in rendered


def test_card_with_manual_unblock_badge_is_parsed_as_healthy() -> None:
    # 模拟线上清风页面状态栏附带“点击解锁”徽章的真实结构，同时验证异常状态仍会被拦截
    healthy_with_unblock = f"""
    <div class="card">
      <div class="card-body">
        <p class="card-subtitle mb-2 text-muted">状态:
          <span class="badge bg-green text-green-fg">正常</span>
          <span class="badge bg-orange manual-unblock text-orange-fg" hx-post="/share/unlock">点击解锁</span>
        </p>
        <p class="card-subtitle mb-2 text-muted">账号信息: 美区已解锁小火箭</p>
        <div class="account-row"><span class="label">Apple ID</span><span data-account-value>unblock.ok@example.invalid</span></div>
        <div class="password-row"><span class="label">密码</span><button data-clipboard-text="{encrypt('synthetic-unblock-ok')}">复制</button></div>
      </div>
    </div>
    """
    abnormal_with_unblock = f"""
    <div class="card">
      <div class="card-body">
        <p class="card-subtitle mb-2 text-muted">状态:
          <span class="badge bg-red">异常</span>
          <span class="badge bg-orange manual-unblock text-orange-fg" hx-post="/share/unlock">点击解锁</span>
        </p>
        <p class="card-subtitle mb-2 text-muted">账号信息: 美区已解锁小火箭</p>
        <div class="account-row"><span class="label">Apple ID</span><span data-account-value>unblock.bad@example.invalid</span></div>
        <div class="password-row"><span class="label">密码</span><button data-clipboard-text="{encrypt('synthetic-unblock-bad')}">复制</button></div>
      </div>
    </div>
    """
    records = adapter().parse_response(html(healthy_with_unblock, abnormal_with_unblock))
    assert [(item.username, item.password) for item in records] == [
        ("unblock.ok@example.invalid", "synthetic-unblock-ok")
    ]
    assert records[0].features == ("shadowrocket_purchased", "source_qingfeng")


def _xtime(value: int) -> int:
    return ((value << 1) ^ 0x1B) & 0xFF if (value & 0x80) else (value << 1) & 0xFF


def _encrypt_cryptojs_ecb_independent(plaintext: bytes, key_text: str) -> str:
    """独立实现的字节级 Rijndael AES-ECB 加密器（支持 64B 密钥 22 轮）用于交叉校验解密实现。"""
    key_bytes = key_text.encode("utf-8")
    key_words = [int.from_bytes(key_bytes[i : i + 4], "big") for i in range(0, len(key_bytes), 4)]
    key_size = len(key_words)
    n_rounds = key_size + 6
    rcon = (0x00, 0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40, 0x80, 0x1B, 0x36)
    schedule: list[int] = []
    for row in range((n_rounds + 1) * 4):
        if row < key_size:
            schedule.append(key_words[row])
            continue
        t = schedule[row - 1]
        if row % key_size == 0:
            t = ((t << 8) | (t >> 24)) & 0xFFFFFFFF
            t = (
                (_SBOX[t >> 24] << 24)
                | (_SBOX[(t >> 16) & 0xFF] << 16)
                | (_SBOX[(t >> 8) & 0xFF] << 8)
                | _SBOX[t & 0xFF]
            ) ^ (rcon[row // key_size] << 24)
        elif key_size > 6 and row % key_size == 4:
            t = (
                (_SBOX[t >> 24] << 24)
                | (_SBOX[(t >> 16) & 0xFF] << 16)
                | (_SBOX[(t >> 8) & 0xFF] << 8)
                | _SBOX[t & 0xFF]
            )
        schedule.append((schedule[row - key_size] ^ t) & 0xFFFFFFFF)

    padder = padding.PKCS7(128).padder()
    padded = padder.update(plaintext) + padder.finalize()
    encrypted = bytearray()
    for offset in range(0, len(padded), 16):
        # 4x4 列优先状态矩阵 state[col][row]
        state = [list(padded[offset + c * 4 : offset + (c + 1) * 4]) for c in range(4)]

        def add_round_key(round_idx: int) -> None:
            for col in range(4):
                word = schedule[round_idx * 4 + col]
                for row_idx in range(4):
                    state[col][row_idx] ^= (word >> (24 - 8 * row_idx)) & 0xFF

        add_round_key(0)
        for rnd in range(1, n_rounds + 1):
            # SubBytes
            for col in range(4):
                for row_idx in range(4):
                    state[col][row_idx] = _SBOX[state[col][row_idx]]
            # ShiftRows
            state[0][1], state[1][1], state[2][1], state[3][1] = state[1][1], state[2][1], state[3][1], state[0][1]
            state[0][2], state[1][2], state[2][2], state[3][2] = state[2][2], state[3][2], state[0][2], state[1][2]
            state[0][3], state[1][3], state[2][3], state[3][3] = state[3][3], state[0][3], state[1][3], state[2][3]
            # MixColumns（最后一轮省略）
            if rnd < n_rounds:
                for col in range(4):
                    a0, a1, a2, a3 = state[col]
                    xor_all = a0 ^ a1 ^ a2 ^ a3
                    state[col] = [
                        a0 ^ xor_all ^ _xtime(a0 ^ a1),
                        a1 ^ xor_all ^ _xtime(a1 ^ a2),
                        a2 ^ xor_all ^ _xtime(a2 ^ a3),
                        a3 ^ xor_all ^ _xtime(a3 ^ a0),
                    ]
            add_round_key(rnd)
        for col in range(4):
            encrypted.extend(state[col])
    return base64.b64encode(bytes(encrypted)).decode("ascii")


def test_cryptojs_64byte_22round_aes_ecb_roundtrip() -> None:
    # 先验证测试加密器在标准 32B/14 轮模式下与 cryptography 完全等价
    key_32 = "0123456789abcdef0123456789abcdef"
    sample = b'{"ok":true,"note":"alignment-check"}'
    ct_32 = _encrypt_cryptojs_ecb_independent(sample, key_32)
    dec_32 = Cipher(algorithms.AES(key_32.encode()), modes.ECB()).decryptor()
    raw_padded = dec_32.update(base64.b64decode(ct_32)) + dec_32.finalize()
    unpadder = padding.PKCS7(128).unpadder()
    assert unpadder.update(raw_padded) + unpadder.finalize() == sample

    # 校验 64 字节（16 words / 22 轮）x-signature 加密后，生产解密函数可精确还原含整块与中文载荷
    sig_key = hashlib.sha256(b"synthetic-test-vector").hexdigest()
    assert len(sig_key) == 64
    for payload in (
        b"0123456789abcdef",  # 精确 16 字节以测试满块 PKCS7 填充
        json.dumps(
            {
                "code": "bta94",
                "accounts": [{"desc": "美区已解锁小火箭", "username": "u@example.invalid"}],
            },
            ensure_ascii=False,
        ).encode("utf-8"),
    ):
        cipher_b64 = _encrypt_cryptojs_ecb_independent(payload, sig_key)
        assert decrypt_cryptojs_aes_ecb(cipher_b64, sig_key) == payload

    with pytest.raises(ValueError):
        decrypt_cryptojs_aes_ecb(
            _encrypt_cryptojs_ecb_independent(b"secret", sig_key),
            "0" * 64,
        )


def _wooz_sample_payload(*, include_healthy: bool = True) -> dict[str, object]:
    accounts: list[dict[str, object]] = []
    if include_healthy:
        accounts.append(
            {
                "desc": "美区已解锁小火箭",
                "username": "healthy.ok@example.invalid",
                "password": "synthetic-wooz-pass-1",
                "last_check_time": "2026-12-15 16:43:34",
                "code_api_url": None,
                "status_map": {"value": 200, "label": "正常", "color": "success"},
                "country_map": {"label": "美国", "value": "USA", "short": "US"},
                "is_two_factor": False,
            }
        )
    accounts.extend(
        [
            {
                "desc": "美区已解锁小火箭",
                "username": "need.2fa@example.invalid",
                "password": "synthetic-wooz-pass-2",
                "last_check_time": "2026-12-15 16:38:29",
                "status_map": {"value": 1010, "label": "需要双重认证", "color": "error"},
                "country_map": {"label": "美国", "value": "USA", "short": "US"},
                "is_two_factor": False,
            },
            {
                "desc": "美区已解锁小火箭",
                "username": "flag.2fa@example.invalid",
                "password": "synthetic-wooz-pass-3",
                "last_check_time": "2026-12-15 16:38:29",
                "status_map": {"value": 200, "label": "正常", "color": "success"},
                "country_map": {"label": "美国", "value": "USA", "short": "US"},
                "is_two_factor": True,
            },
            {
                "desc": "美区普通账号",
                "username": "no.rocket@example.invalid",
                "password": "synthetic-wooz-pass-4",
                "status_map": {"value": 200, "label": "正常", "color": "success"},
                "country_map": {"label": "美国", "value": "USA", "short": "US"},
                "is_two_factor": False,
            },
            {
                "desc": "美区已解锁小火箭（已锁定）",
                "username": "marker.bad@example.invalid",
                "password": "synthetic-wooz-pass-5",
                "status_map": {"value": 200, "label": "正常", "color": "success"},
                "country_map": {"label": "美国", "value": "USA", "short": "US"},
                "is_two_factor": False,
            },
        ]
    )
    return {
        "code": "bta94",
        "is_expired": False,
        "expire_time": None,
        "left_pv": -1,
        "accounts": accounts,
        "template": None,
    }


@pytest.mark.asyncio
async def test_wooz_entry_discovery_headers_cookies_and_filtering() -> None:
    entry_url = "https://entry.example.invalid/"
    seen_requests: list[str] = []
    seen_fingerprints: set[str] = set()
    oi_token = "1797324787.cdd906100d0ec8fe1130cd1956a503d4"

    async def handler(request: httpx.Request) -> httpx.Response:
        url_str = str(request.url)
        seen_requests.append(url_str)
        if url_str == entry_url:
            html_body = (
                '<script src="/s/assets/ignored.js"></script>'
                f'<script>var _oi = "{oi_token}";'
                'ifr.src = "/s/4173/bta94?frame=1&ot=" + encodeURIComponent(_oi);</script>'
            )
            return httpx.Response(
                200,
                headers={
                    "content-type": "text/html; charset=utf-8",
                    "set-cookie": "PHPSESSID=synthetic-session-id; path=/; HttpOnly",
                },
                text=html_body,
            )
        if url_str.startswith("https://entry.example.invalid/s/4173/bta94"):
            assert "PHPSESSID=synthetic-session-id" in request.headers.get("cookie", "")
            assert request.headers["referer"] == entry_url
            assert parse_qs(urlparse(url_str).query)["ot"] == [oi_token]
            return httpx.Response(
                200,
                headers={"content-type": "text/html; charset=utf-8"},
                text=(
                    '<!doctype html><html><head><base href="https://wooz.example.invalid/">'
                    '<script type="module" crossorigin src="/s/assets/index-111.js"></script>'
                    "</head><body><div id='app'></div></body></html>"
                ),
            )
        if url_str.startswith("https://wooz.example.invalid/api/apple/share/4173/bta94"):
            query_fp = parse_qs(urlparse(url_str).query)["fingerprint"][0]
            fp = request.headers["x-fingerprint"]
            ts = request.headers["x-timestamp"]
            nonce = request.headers["x-nonce"]
            sig = request.headers["x-signature"]
            assert fp == query_fp
            assert len(fp) == 32
            assert len(nonce) == 16
            seen_fingerprints.add(fp)
            assert request.headers["x-referrer"] == entry_url
            assert request.headers["origin"] == "https://wooz.example.invalid"
            assert request.headers["referer"] == "https://wooz.example.invalid/s/4173/bta94"
            expected_msg = f"GET\n{fp}\n{ts}\n{nonce}".encode("utf-8")
            expected_sig = stdlib_hmac.new(
                DEFAULT_WOOZ_HMAC_KEY.encode("utf-8"),
                expected_msg,
                hashlib.sha256,
            ).hexdigest()
            assert sig == expected_sig
            plaintext = json.dumps(_wooz_sample_payload(), ensure_ascii=False).encode("utf-8")
            encrypted = _encrypt_cryptojs_ecb_independent(plaintext, sig)
            return httpx.Response(
                200,
                headers={"content-type": "text/plain; charset=utf-8"},
                text=encrypted,
            )
        raise AssertionError(f"unexpected request: {url_str}")

    qingfeng = QingfengAesAdapter(
        alias="qingfeng",
        url=entry_url,
        referer=entry_url,
        timeout_seconds=2,
        max_response_bytes=100_000,
        transport=httpx.MockTransport(handler),
    )
    records = await qingfeng.fetch_accounts()

    assert len(seen_requests) == 3
    assert len(seen_fingerprints) == 1
    assert len(records) == 1
    assert records[0].username == "healthy.ok@example.invalid"
    assert records[0].password == "synthetic-wooz-pass-1"
    assert records[0].region == "美国"
    assert records[0].features == ("shadowrocket_purchased", "source_qingfeng")
    assert records[0].upstream_updated_at is not None


@pytest.mark.asyncio
async def test_wooz_discovery_cache_reuse_and_rediscovery_with_bundle_refresh() -> None:
    entry_url = "https://entry.example.invalid/"
    phase = {"step": 1, "entry_hits": 0, "nonces": []}
    rotated_key = "deadbeef"

    async def handler(request: httpx.Request) -> httpx.Response:
        url_str = str(request.url)
        if url_str == entry_url:
            phase["entry_hits"] += 1
            code = "4173/bta94" if phase["step"] == 1 else "5000/newcode"
            return httpx.Response(
                200,
                headers={
                    "content-type": "text/html",
                    "set-cookie": "PHPSESSID=synth-s2; path=/",
                },
                text=f'<script>var _oi = "111.aaaabbbbccccdddd1111222233334444"; ifr.src = "/s/{code}?frame=1&ot=";</script>',
            )
        if url_str.startswith("https://entry.example.invalid/s/"):
            js_path = "/s/assets/index-old.js" if phase["step"] == 1 else "/s/assets/index-rotated.js"
            return httpx.Response(
                200,
                headers={"content-type": "text/html"},
                text=f'<html><head><base href="https://wooz.example.invalid/"><script src="{js_path}"></script></head></html>',
            )
        if url_str == "https://wooz.example.invalid/s/assets/index-rotated.js":
            return httpx.Response(
                200,
                headers={"content-type": "application/javascript"},
                text=f'function sig(c,y,g,A){{return Yy(`${{c}}\\n${{y}}\\n${{g}}\\n${{A}}`,"{rotated_key}")}}',
            )
        if url_str.startswith("https://wooz.example.invalid/api/apple/share/4173/bta94"):
            if phase["step"] >= 2:
                return httpx.Response(404, json={"code": 404, "message": "not found"})
            phase["nonces"].append(request.headers["x-nonce"])
            sig = request.headers["x-signature"]
            return httpx.Response(
                200,
                text=_encrypt_cryptojs_ecb_independent(
                    json.dumps(_wooz_sample_payload(), ensure_ascii=False).encode(),
                    sig,
                ),
            )
        if url_str.startswith("https://wooz.example.invalid/api/apple/share/5000/newcode"):
            fp = request.headers["x-fingerprint"]
            ts = request.headers["x-timestamp"]
            nonce = request.headers["x-nonce"]
            sig = request.headers["x-signature"]
            rotated_sig = stdlib_hmac.new(
                rotated_key.encode(),
                f"GET\n{fp}\n{ts}\n{nonce}".encode(),
                hashlib.sha256,
            ).hexdigest()
            if sig != rotated_sig:
                return httpx.Response(403, json={"code": 403, "error_code": "E_BADREQUEST"})
            return httpx.Response(
                200,
                text=_encrypt_cryptojs_ecb_independent(
                    json.dumps(_wooz_sample_payload(), ensure_ascii=False).encode(),
                    sig,
                ),
            )
        raise AssertionError(f"unexpected url: {url_str}")

    qingfeng = QingfengAesAdapter(
        alias="qingfeng",
        url=entry_url,
        referer=entry_url,
        timeout_seconds=2,
        max_response_bytes=100_000,
        discovery_cache_seconds=2400,
        transport=httpx.MockTransport(handler),
    )

    first = await qingfeng.fetch_accounts()
    second = await qingfeng.fetch_accounts()
    assert len(first) == 1 and len(second) == 1
    assert phase["entry_hits"] == 1
    assert len(set(phase["nonces"])) == 2

    # 模拟旧分享路径失效（404）+ HMAC key 升级：自动触发重发现并从同源 bundle 提取新密钥解密
    phase["step"] = 2
    third = await qingfeng.fetch_accounts()
    assert len(third) == 1
    assert phase["entry_hits"] == 2


@pytest.mark.asyncio
async def test_wooz_direct_share_url_and_all_unhealthy_handling() -> None:
    share_url = "https://wooz.example.invalid/s/4173/bta94"
    mode = {"healthy": True}

    async def handler(request: httpx.Request) -> httpx.Response:
        assert str(request.url).startswith("https://wooz.example.invalid/api/apple/share/4173/bta94")
        sig = request.headers["x-signature"]
        body = json.dumps(_wooz_sample_payload(include_healthy=mode["healthy"]), ensure_ascii=False).encode()
        return httpx.Response(200, text=_encrypt_cryptojs_ecb_independent(body, sig))

    qingfeng = QingfengAesAdapter(
        alias="qingfeng",
        url=share_url,
        referer="https://entry.example.invalid/",
        timeout_seconds=2,
        max_response_bytes=100_000,
        transport=httpx.MockTransport(handler),
    )
    records = await qingfeng.fetch_accounts()
    assert [item.username for item in records] == ["healthy.ok@example.invalid"]

    mode["healthy"] = False
    with pytest.raises(QingfengSourceError) as caught:
        await qingfeng.fetch_accounts()
    assert caught.value.reason == "no_healthy_accounts"


@pytest.mark.asyncio
async def test_wooz_ssrf_blocks_private_targets_unsafe_base_href_and_log_leaks(
    caplog: pytest.LogCaptureFixture,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    for unsafe in (
        "https://127.0.0.1/share",
        "https://localhost/share",
        "https://192.168.1.10/share",
        "https://[::1]/share",
    ):
        with pytest.raises(ValueError, match="invalid qingfeng source"):
            QingfengAesAdapter(
                alias="qingfeng",
                url=unsafe,
                referer="https://entry.example.invalid/",
                timeout_seconds=2,
                max_response_bytes=50_000,
            )

    # 动态发现阶段返回内网元数据 base href 或 http:// 明文基址，必须阻断且不产生后续请求
    for bad_base in ("http://wooz.example.invalid/", "https://169.254.169.254/"):
        async def bad_handler(request: httpx.Request, base: str = bad_base) -> httpx.Response:
            if str(request.url) == "https://entry.example.invalid/":
                return httpx.Response(
                    200,
                    headers={"content-type": "text/html"},
                    text='<script>var _oi="111.aaaabbbbccccdddd1111222233334444";ifr.src="/s/4173/bta94?frame=1&ot=";</script>',
                )
            if str(request.url).startswith("https://entry.example.invalid/s/"):
                return httpx.Response(
                    200,
                    headers={"content-type": "text/html"},
                    text=f'<html><head><base href="{base}"></head></html>',
                )
            raise AssertionError(f"forbidden request dispatched to {request.url}")

        adapter_bad = QingfengAesAdapter(
            alias="qingfeng",
            url="https://entry.example.invalid/",
            referer="https://entry.example.invalid/",
            timeout_seconds=2,
            max_response_bytes=50_000,
            transport=httpx.MockTransport(bad_handler),
        )
        with caplog.at_level(logging.INFO):
            with pytest.raises(QingfengSourceError) as caught:
                await adapter_bad.fetch_accounts()
        assert caught.value.reason == "unsafe_target"
        assert "169.254" not in caplog.text
        assert "entry.example.invalid" not in caplog.text

    # 在线模式下验证 DNS 解析返回私网地址时触发 unsafe_target 拦截
    class FakeLoop:
        async def getaddrinfo(self, *_args, **_kwargs):
            return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("10.0.0.8", 443))]

    monkeypatch.setattr(asyncio, "get_running_loop", lambda: FakeLoop())
    online_adapter = QingfengAesAdapter(
        alias="qingfeng",
        url="https://entry.example.invalid/",
        referer="https://entry.example.invalid/",
        timeout_seconds=2,
        max_response_bytes=50_000,
    )
    with pytest.raises(QingfengSourceError) as caught_dns:
        await online_adapter.fetch_accounts()
    assert caught_dns.value.reason == "unsafe_target"
