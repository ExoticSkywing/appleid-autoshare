from __future__ import annotations

import asyncio
import base64
import binascii
import hashlib
import hmac
import ipaddress
import json
import logging
import re
import secrets
import socket
import time
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Any
from urllib.parse import quote, urlparse

import httpx
from bs4 import BeautifulSoup, Tag
from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives import padding
from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes

from app.adapters.base import BaseAdapter, upstream_ssl_context
from app.models import CandidateAccount

logger = logging.getLogger("app.ingestion")

# 清风新版 Applo/wooz 前端默认 HMAC 签名密钥，若上游改版会在重发现阶段尝试从 JS bundle 提取更新
DEFAULT_WOOZ_HMAC_KEY = "61ad720d"
_DEFAULT_DISCOVERY_CACHE_SECONDS = 2400
_MIN_DISCOVERY_CACHE_SECONDS = 1800
_MAX_DISCOVERY_CACHE_SECONDS = 3600
_MAX_BUNDLE_BYTES = 2_097_152
_SHANGHAI_TZ = timezone(timedelta(hours=8))

_CHROME_UA = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
    "AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/131.0.0.0 Safari/537.36"
)
_CHROME_SEC_CH_UA = '"Google Chrome";v="131", "Chromium";v="131", "Not_A Brand";v="24"'

_EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
_SEED_RE = re.compile(
    r"CryptoJS\s*\.\s*SHA256\s*\(\s*(['\"])([a-fA-F0-9]{32})\1\s*\)",
    re.IGNORECASE,
)
_PACKER_ARGS_RE = re.compile(
    r"return\s+p\s*\}\s*\(\s*\"(?P<payload>.*?)\"\s*,\s*"
    r"(?P<radix>\d+)\s*,\s*(?P<count>\d+)\s*,\s*\"(?P<symbols>.*?)\""
    r"\s*\.\s*split\(\s*\"\|\"\s*\)\s*,\s*\d+\s*,\s*\{\s*\}\s*\)\s*\)",
    re.DOTALL,
)
_CUSTOM_PACKER_RE = re.compile(
    r"\}\s*\(\s*(['\"])(?P<payload>(?:\\.|(?!\1).)*)\1\s*,\s*\d+\s*,\s*"
    r"(['\"])(?P<alphabet>(?:\\.|(?!\3).)*)\3\s*,\s*"
    r"(?P<offset>\d+)\s*,\s*(?P<radix>\d+)\s*,\s*\d+\s*\)\s*\)\s*;?",
    re.DOTALL,
)

# 主站发现及 Applo/wooz 路径提取正则
_OI_RE = re.compile(r"""(?:var|let|const)\s+_oi\s*=\s*(['"])([A-Za-z0-9._-]{8,128})\1""")
_IFRAME_SHARE_RE = re.compile(
    r"""(['"])/s/(?:(?P<uid>\d{1,12})/)?(?P<code>[A-Za-z0-9_-]{2,64})(?:\?(?:frame|ot)=[^'"]*|\1)"""
)
_DIRECT_WOOZ_PATH_RE = re.compile(
    r"""^/(?:api/apple/share|s)/(?:(?P<uid>\d{1,12})/)?(?P<code>[A-Za-z0-9_-]{2,64})/?$"""
)
_BASE_HREF_RE = re.compile(r"""<base\b[^>]*\bhref\s*=\s*(['"])([^'"]+)\1""", re.IGNORECASE)
_BUNDLE_SRC_RE = re.compile(
    r"""<script\b[^>]*\bsrc\s*=\s*(['"])([^'"]*?/s/assets/index-[^'"]+?\.js)\1""",
    re.IGNORECASE,
)
_BUNDLE_HMAC_RE = re.compile(
    r"""\(\s*`[^`]{1,80}(?:\\n|\n)[^`]{1,80}`\s*,\s*(['"])([0-9A-Za-z_-]{6,64})\1\s*\)"""
)

_STATUS_SELECTORS = ".account-status, [data-account-status], .card-subtitle"
_PURCHASE_SELECTORS = ".purchase-status, [data-purchase-status], .card-subtitle"
_HEALTHY_VALUES = frozenset({"状态:正常", "状态：正常", "状态正常", "正常"})
_PURCHASE_VALUES = frozenset(
    {
        "账号信息:美区已解锁小火箭",
        "账号信息：美区已解锁小火箭",
        "美区已解锁小火箭",
        "已解锁小火箭",
        "美区已购小火箭",
        "已购小火箭",
        "美区已购买小火箭",
        "已购买小火箭",
    }
)
_DEFAULT_UNHEALTHY_MARKERS = (
    "已锁定",
    "无法获取验证码",
    "需验证码",
    "密码错误",
    "异常",
    "失效",
)
_CHALLENGE_MARKERS = (
    "checking your browser",
    "just a moment",
    "captcha",
    "cf-chl-",
    "challenge-platform",
)
_FORBIDDEN_HOSTNAMES = frozenset(
    {
        "localhost",
        "localhost.localdomain",
        "ip6-localhost",
        "ip6-loopback",
    }
)
_FORBIDDEN_HOSTNAME_SUFFIXES = (
    ".localhost",
    ".local",
    ".internal",
    ".home.arpa",
)
_MAX_PACKED_SCRIPT_BYTES = 200_000
_MAX_PACKER_SYMBOLS = 4_096
_MAX_UNPACKED_BYTES = 500_000

_RCON = (0x00, 0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40, 0x80, 0x1B, 0x36)


def _build_aes_tables() -> tuple[list[int], list[int], list[int], list[int], list[int], list[int]]:
    # 依据 GF(2^8) 有限域递推生成 AES S-Box、逆 S-Box 与 4 张逆列混淆查找表，避免手写常量表引入笔误
    doubled = [(i << 1) ^ 0x11B if i >= 128 else (i << 1) for i in range(256)]
    sbox = [0] * 256
    inv_sbox = [0] * 256
    inv_mix_0 = [0] * 256
    inv_mix_1 = [0] * 256
    inv_mix_2 = [0] * 256
    inv_mix_3 = [0] * 256
    x = 0
    xi = 0
    for _ in range(256):
        sx = xi ^ (xi << 1) ^ (xi << 2) ^ (xi << 3) ^ (xi << 4)
        sx = ((sx >> 8) ^ (sx & 0xFF) ^ 0x63) & 0xFF
        sbox[x] = sx
        inv_sbox[sx] = x
        x2 = doubled[x]
        x4 = doubled[x2]
        x8 = doubled[x4]
        inv_t = (
            (x8 * 0x1010101)
            ^ (x4 * 0x10001)
            ^ (x2 * 0x101)
            ^ (x * 0x1010100)
        ) & 0xFFFFFFFF
        inv_mix_0[sx] = ((inv_t << 24) | (inv_t >> 8)) & 0xFFFFFFFF
        inv_mix_1[sx] = ((inv_t << 16) | (inv_t >> 16)) & 0xFFFFFFFF
        inv_mix_2[sx] = ((inv_t << 8) | (inv_t >> 24)) & 0xFFFFFFFF
        inv_mix_3[sx] = inv_t
        if x == 0:
            x = xi = 1
        else:
            x = x2 ^ doubled[doubled[doubled[x8 ^ x2]]]
            xi ^= doubled[doubled[xi]]
    return sbox, inv_sbox, inv_mix_0, inv_mix_1, inv_mix_2, inv_mix_3


_SBOX, _INV_SBOX, _INV_SUB_MIX_0, _INV_SUB_MIX_1, _INV_SUB_MIX_2, _INV_SUB_MIX_3 = _build_aes_tables()


def _expand_cryptojs_key_schedule(key_bytes: bytes) -> tuple[list[int], int]:
    # CryptoJS 支持任意 4 字节对齐密钥长度（wooz.cc 使用 64B UTF-8 x-signature -> key_size=16 -> 22 轮）
    if not key_bytes or len(key_bytes) % 4 != 0:
        raise ValueError("invalid AES key length")
    key_words = [
        int.from_bytes(key_bytes[idx : idx + 4], "big")
        for idx in range(0, len(key_bytes), 4)
    ]
    key_size = len(key_words)
    if key_size < 4 or key_size > 40:
        raise ValueError("unsupported AES key size")
    n_rounds = key_size + 6
    ks_rows = (n_rounds + 1) * 4
    key_schedule: list[int] = []
    for ks_row in range(ks_rows):
        if ks_row < key_size:
            key_schedule.append(key_words[ks_row])
            continue
        t = key_schedule[ks_row - 1]
        if ks_row % key_size == 0:
            t = ((t << 8) | (t >> 24)) & 0xFFFFFFFF
            t = (
                (_SBOX[t >> 24] << 24)
                | (_SBOX[(t >> 16) & 0xFF] << 16)
                | (_SBOX[(t >> 8) & 0xFF] << 8)
                | _SBOX[t & 0xFF]
            )
            t ^= _RCON[ks_row // key_size] << 24
        elif key_size > 6 and ks_row % key_size == 4:
            t = (
                (_SBOX[t >> 24] << 24)
                | (_SBOX[(t >> 16) & 0xFF] << 16)
                | (_SBOX[(t >> 8) & 0xFF] << 8)
                | _SBOX[t & 0xFF]
            )
        key_schedule.append((key_schedule[ks_row - key_size] ^ t) & 0xFFFFFFFF)
    return key_schedule, n_rounds


def _derive_cryptojs_inv_schedule(key_schedule: list[int]) -> list[int]:
    ks_rows = len(key_schedule)
    inv_schedule = [0] * ks_rows
    for inv_row in range(ks_rows):
        ks_row = ks_rows - inv_row
        t = key_schedule[ks_row] if (inv_row % 4) else key_schedule[ks_row - 4]
        if inv_row < 4 or ks_row <= 4:
            inv_schedule[inv_row] = t
        else:
            inv_schedule[inv_row] = (
                _INV_SUB_MIX_0[_SBOX[t >> 24]]
                ^ _INV_SUB_MIX_1[_SBOX[(t >> 16) & 0xFF]]
                ^ _INV_SUB_MIX_2[_SBOX[(t >> 8) & 0xFF]]
                ^ _INV_SUB_MIX_3[_SBOX[t & 0xFF]]
            ) & 0xFFFFFFFF
    return inv_schedule


def decrypt_cryptojs_aes_ecb(ciphertext_b64: str, key_text: str) -> bytes:
    """使用与 CryptoJS 等价的多轮 AES-ECB 解密 Base64 密文并校验 PKCS7 填充。"""
    cleaned = "".join(ciphertext_b64.split())
    if not cleaned:
        raise ValueError("empty ciphertext")
    ciphertext = base64.b64decode(cleaned, validate=True)
    if not ciphertext or len(ciphertext) % 16 != 0:
        raise ValueError("invalid AES block length")
    key_schedule, n_rounds = _expand_cryptojs_key_schedule(key_text.encode("utf-8"))
    inv_schedule = _derive_cryptojs_inv_schedule(key_schedule)

    plaintext = bytearray()
    for offset in range(0, len(ciphertext), 16):
        m0 = int.from_bytes(ciphertext[offset : offset + 4], "big")
        m1 = int.from_bytes(ciphertext[offset + 4 : offset + 8], "big")
        m2 = int.from_bytes(ciphertext[offset + 8 : offset + 12], "big")
        m3 = int.from_bytes(ciphertext[offset + 12 : offset + 16], "big")

        # 与 CryptoJS decryptBlock 对齐：预先对换第 2、4 列以完成逆向行移位
        s0 = m0 ^ inv_schedule[0]
        s1 = m3 ^ inv_schedule[1]
        s2 = m2 ^ inv_schedule[2]
        s3 = m1 ^ inv_schedule[3]
        ks_row = 4
        for _ in range(1, n_rounds):
            t0 = (
                _INV_SUB_MIX_0[s0 >> 24]
                ^ _INV_SUB_MIX_1[(s1 >> 16) & 0xFF]
                ^ _INV_SUB_MIX_2[(s2 >> 8) & 0xFF]
                ^ _INV_SUB_MIX_3[s3 & 0xFF]
                ^ inv_schedule[ks_row]
            ) & 0xFFFFFFFF
            t1 = (
                _INV_SUB_MIX_0[s1 >> 24]
                ^ _INV_SUB_MIX_1[(s2 >> 16) & 0xFF]
                ^ _INV_SUB_MIX_2[(s3 >> 8) & 0xFF]
                ^ _INV_SUB_MIX_3[s0 & 0xFF]
                ^ inv_schedule[ks_row + 1]
            ) & 0xFFFFFFFF
            t2 = (
                _INV_SUB_MIX_0[s2 >> 24]
                ^ _INV_SUB_MIX_1[(s3 >> 16) & 0xFF]
                ^ _INV_SUB_MIX_2[(s0 >> 8) & 0xFF]
                ^ _INV_SUB_MIX_3[s1 & 0xFF]
                ^ inv_schedule[ks_row + 2]
            ) & 0xFFFFFFFF
            t3 = (
                _INV_SUB_MIX_0[s3 >> 24]
                ^ _INV_SUB_MIX_1[(s0 >> 16) & 0xFF]
                ^ _INV_SUB_MIX_2[(s1 >> 8) & 0xFF]
                ^ _INV_SUB_MIX_3[s2 & 0xFF]
                ^ inv_schedule[ks_row + 3]
            ) & 0xFFFFFFFF
            ks_row += 4
            s0, s1, s2, s3 = t0, t1, t2, t3

        r0 = (
            (_INV_SBOX[s0 >> 24] << 24)
            | (_INV_SBOX[(s1 >> 16) & 0xFF] << 16)
            | (_INV_SBOX[(s2 >> 8) & 0xFF] << 8)
            | _INV_SBOX[s3 & 0xFF]
        ) ^ inv_schedule[ks_row]
        r1 = (
            (_INV_SBOX[s1 >> 24] << 24)
            | (_INV_SBOX[(s2 >> 16) & 0xFF] << 16)
            | (_INV_SBOX[(s3 >> 8) & 0xFF] << 8)
            | _INV_SBOX[s0 & 0xFF]
        ) ^ inv_schedule[ks_row + 1]
        r2 = (
            (_INV_SBOX[s2 >> 24] << 24)
            | (_INV_SBOX[(s3 >> 16) & 0xFF] << 16)
            | (_INV_SBOX[(s0 >> 8) & 0xFF] << 8)
            | _INV_SBOX[s1 & 0xFF]
        ) ^ inv_schedule[ks_row + 2]
        r3 = (
            (_INV_SBOX[s3 >> 24] << 24)
            | (_INV_SBOX[(s0 >> 16) & 0xFF] << 16)
            | (_INV_SBOX[(s1 >> 8) & 0xFF] << 8)
            | _INV_SBOX[s2 & 0xFF]
        ) ^ inv_schedule[ks_row + 3]

        plaintext.extend((r0 & 0xFFFFFFFF).to_bytes(4, "big"))
        plaintext.extend((r3 & 0xFFFFFFFF).to_bytes(4, "big"))
        plaintext.extend((r2 & 0xFFFFFFFF).to_bytes(4, "big"))
        plaintext.extend((r1 & 0xFFFFFFFF).to_bytes(4, "big"))

    pad = plaintext[-1]
    if not 1 <= pad <= 16 or any(byte != pad for byte in plaintext[-pad:]):
        raise ValueError("invalid PKCS7 padding")
    return bytes(plaintext[:-pad])


class QingfengSourceError(RuntimeError):
    """Fixed, redacted failure classification for the encrypted HTML source."""

    def __init__(self, reason: str) -> None:
        self.reason = reason
        super().__init__(reason)


@dataclass(frozen=True, slots=True)
class _DiscoveredTarget:
    origin: str
    api_url: str
    share_referer: str
    entry_referer: str
    hmac_key: str
    bundle_url: str | None
    discovered_at: float
    from_entry: bool


class QingfengAesAdapter(BaseAdapter):
    def __init__(
        self,
        *,
        alias: str,
        url: str,
        referer: str,
        timeout_seconds: float,
        max_response_bytes: int,
        unhealthy_markers: tuple[str, ...] = _DEFAULT_UNHEALTHY_MARKERS,
        discovery_cache_seconds: int = _DEFAULT_DISCOVERY_CACHE_SECONDS,
        hmac_secret: str = DEFAULT_WOOZ_HMAC_KEY,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        if not _valid_https_url(url) or not _valid_https_url(referer):
            raise ValueError("invalid qingfeng source endpoint configuration")
        if not hmac_secret or any(ch in hmac_secret for ch in "\r\n"):
            raise ValueError("invalid qingfeng hmac configuration")
        super().__init__(
            alias=alias,
            url=url,
            timeout_seconds=timeout_seconds,
            max_response_bytes=max_response_bytes,
            unhealthy_markers=unhealthy_markers,
            headers={
                "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
                "Accept-Language": "en-US,en;q=0.9",
                "Cache-Control": "no-cache",
                "Pragma": "no-cache",
                "Referer": referer,
                "Sec-Ch-Ua": _CHROME_SEC_CH_UA,
                "Sec-Ch-Ua-Mobile": "?0",
                "Sec-Ch-Ua-Platform": '"macOS"',
                "Sec-Fetch-Dest": "document",
                "Sec-Fetch-Mode": "navigate",
                "Sec-Fetch-Site": "cross-site",
                "Upgrade-Insecure-Requests": "1",
                "User-Agent": _CHROME_UA,
            },
            transport=transport,
        )
        self._referer = referer
        self._hmac_secret = hmac_secret
        self._discovery_cache_seconds = min(
            max(int(discovery_cache_seconds), _MIN_DISCOVERY_CACHE_SECONDS),
            _MAX_DISCOVERY_CACHE_SECONDS,
        )
        self._fingerprint = secrets.token_hex(16)
        self._discovered: _DiscoveredTarget | None = None

    def __repr__(self) -> str:
        return f"{type(self).__name__}(alias={self.alias!r})"

    async def _ensure_safe_target(self, target_url: str) -> None:
        # 静态协议与私网/回环 IP 检查始终生效；在线连接前再对 DNS 解析结果复检以阻断 DNS 重绑定 SSRF
        if not _valid_https_url(target_url):
            raise QingfengSourceError("unsafe_target")
        if self._transport is not None:
            return
        parsed = urlparse(target_url)
        host = parsed.hostname
        if not host:
            raise QingfengSourceError("unsafe_target")
        port = parsed.port or 443
        try:
            infos = await asyncio.get_running_loop().getaddrinfo(
                host,
                port,
                type=socket.SOCK_STREAM,
            )
        except OSError as exc:
            raise QingfengSourceError("network_failed") from exc
        if not infos:
            raise QingfengSourceError("unsafe_target")
        for info in infos:
            sockaddr = info[4]
            if not sockaddr:
                continue
            addr = sockaddr[0]
            if not _is_safe_ip_literal(addr):
                raise QingfengSourceError("unsafe_target")

    async def _read_limited_body(self, response: httpx.Response, max_bytes: int) -> bytes:
        declared = response.headers.get("content-length")
        if declared:
            try:
                if int(declared) > max_bytes:
                    raise QingfengSourceError("network_failed")
            except ValueError as exc:
                raise QingfengSourceError("network_failed") from exc
        chunks: list[bytes] = []
        total = 0
        async for chunk in response.aiter_bytes():
            total += len(chunk)
            if total > max_bytes:
                raise QingfengSourceError("network_failed")
            chunks.append(chunk)
        return b"".join(chunks)

    def _new_client(self) -> httpx.AsyncClient:
        return httpx.AsyncClient(
            timeout=httpx.Timeout(self._timeout_seconds),
            verify=upstream_ssl_context(),
            follow_redirects=False,
            trust_env=False,
            transport=self._transport,
        )

    def _build_direct_target(self, target_url: str) -> _DiscoveredTarget | None:
        parsed = urlparse(target_url)
        match = _DIRECT_WOOZ_PATH_RE.fullmatch(parsed.path)
        if not match or not parsed.netloc:
            return None
        origin = f"https://{parsed.netloc}"
        uid = match.group("uid")
        code = match.group("code")
        share_path = f"/s/{uid}/{code}" if uid else f"/s/{code}"
        api_path = f"/api/apple/share/{uid}/{code}" if uid else f"/api/apple/share/{code}"
        return _DiscoveredTarget(
            origin=origin,
            api_url=f"{origin}{api_path}?fingerprint={self._fingerprint}",
            share_referer=f"{origin}{share_path}",
            entry_referer=self._referer,
            hmac_key=self._hmac_secret,
            bundle_url=None,
            discovered_at=time.monotonic(),
            from_entry=False,
        )

    def _build_wooz_headers(self, target: _DiscoveredTarget, *, timestamp: str, nonce: str) -> tuple[dict[str, str], str]:
        msg = f"GET\n{self._fingerprint}\n{timestamp}\n{nonce}".encode("utf-8")
        signature = hmac.new(target.hmac_key.encode("utf-8"), msg, hashlib.sha256).hexdigest()
        headers = {
            "Accept": "*/*",
            "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
            "Cache-Control": "no-cache",
            "Content-Type": "application/json",
            "Origin": target.origin,
            "Pragma": "no-cache",
            "Referer": target.share_referer,
            "Sec-Ch-Ua": _CHROME_SEC_CH_UA,
            "Sec-Ch-Ua-Mobile": "?0",
            "Sec-Ch-Ua-Platform": '"macOS"',
            "Sec-Fetch-Dest": "empty",
            "Sec-Fetch-Mode": "cors",
            "Sec-Fetch-Site": "same-origin",
            "User-Agent": _CHROME_UA,
            "x-fingerprint": self._fingerprint,
            "x-nonce": nonce,
            "x-referrer": target.entry_referer,
            "x-signature": signature,
            "x-timestamp": timestamp,
        }
        return headers, signature

    async def _discover_from_entry_html(
        self,
        client: httpx.AsyncClient,
        entry_html: str,
    ) -> _DiscoveredTarget | None:
        oi_match = _OI_RE.search(entry_html)
        share_match = _IFRAME_SHARE_RE.search(entry_html)
        if not oi_match or not share_match:
            return None
        oi_token = oi_match.group(2)
        uid = share_match.group("uid")
        code = share_match.group("code")
        share_path = f"/s/{uid}/{code}" if uid else f"/s/{code}"
        api_path = f"/api/apple/share/{uid}/{code}" if uid else f"/api/apple/share/{code}"

        entry_parsed = urlparse(self._url)
        step2_url = f"https://{entry_parsed.netloc}{share_path}?frame=1&ot={quote(oi_token, safe='')}"
        await self._ensure_safe_target(step2_url)
        step2_headers = dict(self._headers)
        step2_headers["Referer"] = self._url
        step2_headers["Sec-Fetch-Site"] = "same-origin"
        step2_headers["Sec-Fetch-Dest"] = "iframe"
        async with client.stream("GET", step2_url, headers=step2_headers) as response:
            if response.status_code == 403:
                raise QingfengSourceError("referer_rejected")
            if response.status_code != 200:
                raise QingfengSourceError("network_failed")
            media_type = response.headers.get("content-type", "").split(";", 1)[0].strip().lower()
            if media_type not in {"text/html", "application/xhtml+xml"}:
                raise QingfengSourceError("markup_drift")
            step2_body = await self._read_limited_body(response, self._max_response_bytes)
        try:
            step2_html = step2_body.decode("utf-8", errors="strict")
        except UnicodeError as exc:
            raise QingfengSourceError("markup_drift") from exc
        if any(marker in step2_html.casefold() for marker in _CHALLENGE_MARKERS):
            raise QingfengSourceError("challenge_returned")

        base_match = _BASE_HREF_RE.search(step2_html)
        if not base_match:
            raise QingfengSourceError("markup_drift")
        raw_base = base_match.group(2).strip()
        if not _valid_https_url(raw_base):
            raise QingfengSourceError("unsafe_target")
        base_parsed = urlparse(raw_base)
        origin = f"https://{base_parsed.netloc}"
        api_url = f"{origin}{api_path}?fingerprint={self._fingerprint}"
        await self._ensure_safe_target(api_url)

        bundle_url: str | None = None
        bundle_match = _BUNDLE_SRC_RE.search(step2_html)
        if bundle_match:
            candidate_src = bundle_match.group(2).strip()
            candidate_bundle = (
                candidate_src if candidate_src.startswith("https://") else f"{origin}/{candidate_src.lstrip('/')}"
            )
            if _valid_https_url(candidate_bundle) and urlparse(candidate_bundle).netloc == base_parsed.netloc:
                bundle_url = candidate_bundle

        return _DiscoveredTarget(
            origin=origin,
            api_url=api_url,
            share_referer=f"{origin}{share_path}",
            entry_referer=self._url,
            hmac_key=self._hmac_secret,
            bundle_url=bundle_url,
            discovered_at=time.monotonic(),
            from_entry=True,
        )

    async def _refresh_hmac_from_bundle(
        self,
        client: httpx.AsyncClient,
        target: _DiscoveredTarget,
    ) -> _DiscoveredTarget | None:
        if not target.bundle_url:
            return None
        try:
            await self._ensure_safe_target(target.bundle_url)
            bundle_headers = {
                "Accept": "*/*",
                "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
                "Origin": target.origin,
                "Referer": target.share_referer,
                "Sec-Fetch-Dest": "script",
                "Sec-Fetch-Mode": "cors",
                "Sec-Fetch-Site": "same-origin",
                "User-Agent": _CHROME_UA,
            }
            async with client.stream("GET", target.bundle_url, headers=bundle_headers) as response:
                if response.status_code != 200:
                    return None
                raw_js = await self._read_limited_body(
                    response,
                    min(max(self._max_response_bytes * 2, 1_048_576), _MAX_BUNDLE_BYTES),
                )
            js_text = raw_js.decode("utf-8", errors="ignore")
        except (QingfengSourceError, httpx.HTTPError, UnicodeError):
            return None
        key_match = _BUNDLE_HMAC_RE.search(js_text)
        if not key_match:
            return None
        new_key = key_match.group(2).strip()
        if not new_key or new_key == target.hmac_key:
            return None
        return _DiscoveredTarget(
            origin=target.origin,
            api_url=target.api_url,
            share_referer=target.share_referer,
            entry_referer=target.entry_referer,
            hmac_key=new_key,
            bundle_url=target.bundle_url,
            discovered_at=target.discovered_at,
            from_entry=target.from_entry,
        )

    async def _request_wooz_api(
        self,
        client: httpx.AsyncClient,
        target: _DiscoveredTarget,
    ) -> list[CandidateAccount]:
        await self._ensure_safe_target(target.api_url)
        timestamp = str(int(time.time()))
        nonce = secrets.token_hex(8)
        headers, signature = self._build_wooz_headers(target, timestamp=timestamp, nonce=nonce)
        async with client.stream("GET", target.api_url, headers=headers) as response:
            if response.status_code == 403:
                raise QingfengSourceError("referer_rejected")
            if response.status_code == 404:
                raise QingfengSourceError("markup_drift")
            if response.status_code != 200:
                raise QingfengSourceError("network_failed")
            body = await self._read_limited_body(response, self._max_response_bytes)
        return parse_wooz_response(
            body,
            signature=signature,
            unhealthy_markers=self._unhealthy_markers,
        )

    async def _fetch_accounts_impl(self) -> list[CandidateAccount]:
        await self._ensure_safe_target(self._url)
        now = time.monotonic()

        # 命中有效发现缓存时直接请求 wooz.cc 数据接口；若遇 403/404/解密失败立即清缓存重发现一次
        if self._discovered is not None and (now - self._discovered.discovered_at) < self._discovery_cache_seconds:
            cached = self._discovered
            try:
                async with self._new_client() as client:
                    return await self._request_wooz_api(client, cached)
            except QingfengSourceError as exc:
                if exc.reason not in {"referer_rejected", "markup_drift", "decrypt_failed"}:
                    raise
                self._discovered = None

        async with self._new_client() as client:
            direct_target = self._build_direct_target(self._url)
            if direct_target is not None:
                return await self._request_wooz_api(client, direct_target)

            async with client.stream("GET", self._url, headers=self._headers) as response:
                if response.status_code == 403:
                    raise QingfengSourceError("referer_rejected")
                if response.status_code != 200:
                    raise QingfengSourceError("network_failed")
                media_type = response.headers.get("content-type", "").split(";", 1)[0].strip().lower()
                if media_type not in {"text/html", "application/xhtml+xml"}:
                    raise QingfengSourceError("markup_drift")
                body = await self._read_limited_body(response, self._max_response_bytes)

            try:
                html_text = body.decode("utf-8", errors="strict")
            except UnicodeError as exc:
                raise QingfengSourceError("markup_drift") from exc
            if any(marker in html_text.casefold() for marker in _CHALLENGE_MARKERS):
                raise QingfengSourceError("challenge_returned")

            discovered = await self._discover_from_entry_html(client, html_text)
            if discovered is None:
                # 兼容旧版 dabaoid HTML 静态加密页面
                return self.parse_response(body)

            self._discovered = discovered
            try:
                return await self._request_wooz_api(client, discovered)
            except QingfengSourceError as exc:
                if exc.reason in {"referer_rejected", "decrypt_failed"} and discovered.bundle_url:
                    refreshed = await self._refresh_hmac_from_bundle(client, discovered)
                    if refreshed is not None:
                        self._discovered = refreshed
                        return await self._request_wooz_api(client, refreshed)
                raise

    async def fetch_accounts(self) -> list[CandidateAccount]:
        started = time.monotonic()
        reason = "network_failed"
        count = 0
        try:
            records = await self._fetch_accounts_impl()
            count = len(records)
            reason = "ok"
            return records
        except QingfengSourceError as exc:
            reason = exc.reason
            raise
        except httpx.HTTPError as exc:
            reason = "network_failed"
            raise QingfengSourceError(reason) from exc
        except (UnicodeError, ValueError, TypeError) as exc:
            reason = "markup_drift"
            raise QingfengSourceError(reason) from exc
        finally:
            duration = int((time.monotonic() - started) * 1000)
            logger.info(
                "source_fetch alias=%s result=%s latency_ms=%d count=%d",
                self.alias,
                reason,
                duration,
                count,
            )

    def parse_response(self, body: bytes) -> list[CandidateAccount]:
        try:
            html = body.decode("utf-8", errors="strict")
        except UnicodeError as exc:
            raise QingfengSourceError("markup_drift") from exc
        folded = html.casefold()
        if any(marker in folded for marker in _CHALLENGE_MARKERS):
            raise QingfengSourceError("challenge_returned")

        soup = BeautifulSoup(html, "html.parser")
        cards = [
            card
            for card in soup.select("[data-account-card], .card")
            if isinstance(card, Tag) and not card.select_one("[data-account-card], .card")
        ]
        if not cards:
            source_signal = any(
                marker in script.get_text(" ", strip=False)
                for script in soup.select("script")
                for marker in ("eval", "CryptoJS.SHA256")
            )
            raise QingfengSourceError("markup_drift" if source_signal else "referer_rejected")
        seed = _extract_seed(soup)

        records: list[CandidateAccount] = []
        for card in cards:
            record = _parse_card(card, seed)
            if record is not None:
                records.append(record)
        if not records:
            raise QingfengSourceError("decrypt_failed")
        return _deduplicate(records)


def _is_forbidden_host_or_ip(host: str) -> bool:
    normalized = host.strip().rstrip(".").casefold()
    if not normalized:
        return True
    if normalized in _FORBIDDEN_HOSTNAMES or any(
        normalized.endswith(suffix) for suffix in _FORBIDDEN_HOSTNAME_SUFFIXES
    ):
        return True
    try:
        ipaddress.ip_address(normalized)
    except ValueError:
        return False
    return not _is_safe_ip_literal(normalized)


def _is_safe_ip_literal(addr: str) -> bool:
    try:
        ip = ipaddress.ip_address(addr)
    except ValueError:
        return False
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped is not None:
        return _is_safe_ip_literal(str(ip.ipv4_mapped))
    return not (
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_multicast
        or ip.is_reserved
        or ip.is_unspecified
    )


def _valid_https_url(value: str) -> bool:
    if not value or any(char in value for char in "\r\n\t "):
        return False
    parsed = urlparse(value)
    return (
        parsed.scheme == "https"
        and parsed.hostname is not None
        and parsed.username is None
        and parsed.password is None
        and not _is_forbidden_host_or_ip(parsed.hostname)
    )


def _parse_shanghai_timestamp(value: Any) -> int | None:
    if not isinstance(value, str):
        return None
    cleaned = value.strip()
    if not cleaned:
        return None
    for fmt in ("%Y-%m-%d %H:%M:%S", "%Y-%m-%dT%H:%M:%S"):
        try:
            dt = datetime.strptime(cleaned, fmt).replace(tzinfo=_SHANGHAI_TZ)
            return int(dt.timestamp())
        except ValueError:
            continue
    return None


def _is_wooz_shadowrocket_purchased(desc: str) -> bool:
    normalized = re.sub(r"\s+", "", desc).replace("：", ":")
    if not normalized:
        return False
    if normalized in _PURCHASE_VALUES:
        return True
    lowered = normalized.casefold()
    if "小火箭" not in normalized and "shadowrocket" not in lowered:
        return False
    negative_tokens = ("未解锁", "未购买", "未购", "未买", "无小火箭", "不含")
    return not any(token in normalized for token in negative_tokens)


def parse_wooz_response(
    body: bytes,
    *,
    signature: str,
    unhealthy_markers: tuple[str, ...] = _DEFAULT_UNHEALTHY_MARKERS,
) -> list[CandidateAccount]:
    """解密并严格过滤 wooz.cc /api/apple/share 返回的账号列表。"""
    try:
        raw_text = body.decode("utf-8", errors="strict").strip()
    except UnicodeError as exc:
        raise QingfengSourceError("markup_drift") from exc
    if not raw_text:
        raise QingfengSourceError("markup_drift")

    if raw_text.startswith(("{", "[")):
        try:
            err_payload = json.loads(raw_text)
        except ValueError as exc:
            raise QingfengSourceError("markup_drift") from exc
        if isinstance(err_payload, dict):
            if err_payload.get("code") == 403 or err_payload.get("error_code") == "E_BADREQUEST":
                raise QingfengSourceError("referer_rejected")
            if err_payload.get("error_type") or err_payload.get("error_message"):
                raise QingfengSourceError("markup_drift")
        raise QingfengSourceError("markup_drift")

    try:
        decrypted_bytes = decrypt_cryptojs_aes_ecb(raw_text, signature)
        payload = json.loads(decrypted_bytes.decode("utf-8", errors="strict"))
    except (ValueError, UnicodeError, binascii.Error) as exc:
        raise QingfengSourceError("decrypt_failed") from exc

    if not isinstance(payload, dict):
        raise QingfengSourceError("markup_drift")
    if payload.get("error_type") or payload.get("error_message"):
        raise QingfengSourceError("markup_drift")
    if payload.get("is_expired") is True:
        raise QingfengSourceError("markup_drift")
    raw_accounts = payload.get("accounts")
    if not isinstance(raw_accounts, list):
        raise QingfengSourceError("markup_drift")

    records: list[CandidateAccount] = []
    for item in raw_accounts:
        if not isinstance(item, dict):
            continue
        username = str(item.get("username") or "").strip()
        password_raw = item.get("password")
        if not isinstance(password_raw, str):
            continue
        password = password_raw.strip()
        if not _EMAIL_RE.fullmatch(username) or not password:
            continue

        status_map = item.get("status_map")
        if not isinstance(status_map, dict):
            continue
        if status_map.get("value") != 200 or str(status_map.get("label") or "").strip() != "正常":
            continue
        if bool(item.get("is_two_factor")):
            continue

        desc = str(item.get("desc") or "").strip()
        if not _is_wooz_shadowrocket_purchased(desc):
            continue

        # 仅检测非密码元字段，避免明文密码参与字符串检查或意外匹配
        safe_metadata_text = json.dumps(
            {key: value for key, value in item.items() if key != "password"},
            ensure_ascii=False,
        ).casefold()
        if any(marker.casefold() in safe_metadata_text for marker in unhealthy_markers if marker):
            continue

        country_map = item.get("country_map")
        region = "US"
        if isinstance(country_map, dict):
            region_candidate = (
                country_map.get("label")
                or country_map.get("value")
                or country_map.get("short")
            )
            if isinstance(region_candidate, str) and region_candidate.strip():
                region = region_candidate.strip()

        records.append(
            CandidateAccount(
                username=username,
                password=password,
                region=region,
                features=("shadowrocket_purchased", "source_qingfeng"),
                upstream_updated_at=_parse_shanghai_timestamp(item.get("last_check_time")),
            )
        )

    if not records:
        raise QingfengSourceError("no_healthy_accounts")
    return _deduplicate(records)


def _extract_seed(soup: BeautifulSoup) -> str:
    packed_seen = False
    candidates: set[str] = set()
    for script in soup.select("script"):
        source = script.string or script.get_text(" ", strip=False)
        candidates.update(match.group(2).lower() for match in _SEED_RE.finditer(source))
        if "eval" not in source or "function" not in source:
            continue
        packed_seen = True
        if "function(h,u,n,t,e,r)" in source:
            unpacked = _unpack_custom_packer(source)
        else:
            unpacked = _unpack_dean_edwards(source)
        candidates.update(match.group(2).lower() for match in _SEED_RE.finditer(unpacked))
    if len(candidates) == 1:
        return next(iter(candidates))
    if len(candidates) > 1:
        raise QingfengSourceError("seed_ambiguous")
    if packed_seen:
        raise QingfengSourceError("unsafe_packer")
    raise QingfengSourceError("seed_missing")


def _decode_js_string(value: str) -> str:
    # Packer inputs are quoted JavaScript strings. Decode only the bounded escape
    # subset needed by the format; never execute JavaScript.
    out: list[str] = []
    index = 0
    while index < len(value):
        char = value[index]
        if char != "\\":
            out.append(char)
            index += 1
            continue
        index += 1
        if index >= len(value):
            raise QingfengSourceError("unsafe_packer")
        escaped = value[index]
        mapping = {"n": "\n", "r": "\r", "t": "\t", "b": "\b", "f": "\f", "v": "\v"}
        if escaped in mapping:
            out.append(mapping[escaped])
            index += 1
        elif escaped in {"\\", "'", '"', "/"}:
            out.append(escaped)
            index += 1
        elif escaped == "x" and index + 2 < len(value):
            try:
                out.append(chr(int(value[index + 1 : index + 3], 16)))
            except ValueError as exc:
                raise QingfengSourceError("unsafe_packer") from exc
            index += 3
        elif escaped == "u" and index + 4 < len(value):
            try:
                out.append(chr(int(value[index + 1 : index + 5], 16)))
            except ValueError as exc:
                raise QingfengSourceError("unsafe_packer") from exc
            index += 5
        else:
            raise QingfengSourceError("unsafe_packer")
    return "".join(out)


def _base_n(value: int, radix: int) -> str:
    alphabet = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ"
    if not 2 <= radix <= len(alphabet):
        raise QingfengSourceError("unsafe_packer")
    if value == 0:
        return "0"
    encoded: list[str] = []
    while value:
        value, remainder = divmod(value, radix)
        encoded.append(alphabet[remainder])
    return "".join(reversed(encoded))


def _unpack_custom_packer(source: str) -> str:
    """Decode the live source's bounded h/u/n/t/e/r character packer."""
    if len(source.encode("utf-8")) > _MAX_PACKED_SCRIPT_BYTES:
        raise QingfengSourceError("unsafe_packer")
    match = _CUSTOM_PACKER_RE.search(source)
    if not match:
        raise QingfengSourceError("unsafe_packer")
    payload = _decode_js_string(match.group("payload"))
    alphabet = _decode_js_string(match.group("alphabet"))
    offset = int(match.group("offset"))
    radix = int(match.group("radix"))
    if not 2 <= radix < len(alphabet) or len(alphabet) > 64:
        raise QingfengSourceError("unsafe_packer")
    separator = alphabet[radix]
    decoded: list[str] = []
    digit_values = {symbol: value for value, symbol in enumerate(alphabet[:radix])}
    for block in payload.split(separator):
        if not block or any(symbol not in digit_values for symbol in block):
            if not block:
                continue
            raise QingfengSourceError("unsafe_packer")
        codepoint = 0
        for symbol in block:
            codepoint = codepoint * radix + digit_values[symbol]
        codepoint -= offset
        if not 0 <= codepoint <= 255:
            raise QingfengSourceError("unsafe_packer")
        decoded.append(chr(codepoint))
        if len(decoded) > _MAX_UNPACKED_BYTES:
            raise QingfengSourceError("unsafe_packer")
    try:
        return "".join(decoded).encode("latin-1").decode("utf-8")
    except UnicodeError as exc:
        raise QingfengSourceError("unsafe_packer") from exc


def _unpack_dean_edwards(source: str) -> str:
    if len(source.encode("utf-8")) > _MAX_PACKED_SCRIPT_BYTES:
        raise QingfengSourceError("unsafe_packer")
    match = _PACKER_ARGS_RE.search(source)
    if not match:
        raise QingfengSourceError("unsafe_packer")
    radix = int(match.group("radix"))
    count = int(match.group("count"))
    if not 2 <= radix <= 62 or not 0 <= count <= _MAX_PACKER_SYMBOLS:
        raise QingfengSourceError("unsafe_packer")
    payload = _decode_js_string(match.group("payload"))
    symbols = _decode_js_string(match.group("symbols")).split("|")
    if count > len(symbols) or len(payload) > _MAX_UNPACKED_BYTES:
        raise QingfengSourceError("unsafe_packer")
    for index in range(count - 1, -1, -1):
        if not symbols[index]:
            continue
        token = _base_n(index, radix)
        replacement = symbols[index]
        payload = re.sub(rf"\b{re.escape(token)}\b", lambda _match: replacement, payload)
        if len(payload) > _MAX_UNPACKED_BYTES:
            raise QingfengSourceError("unsafe_packer")
    return payload


def _node_text_without_unblock(node: Tag) -> str:
    # 剥离页面上附带的手动解锁操作徽章（如“点击解锁”），防止污染状态文案匹配
    ignored_ids = {id(child) for child in node.select(".manual-unblock")}
    if not ignored_ids:
        return node.get_text(" ", strip=True)
    fragments: list[str] = []
    for text_node in node.find_all(string=True):
        if any(id(parent) in ignored_ids for parent in text_node.parents):
            continue
        cleaned = str(text_node).strip()
        if cleaned:
            fragments.append(cleaned)
    return " ".join(fragments)


def _normalized_node_value(node: Tag, data_attribute: str) -> str:
    data_value = node.get(data_attribute)
    value = data_value if isinstance(data_value, str) else _node_text_without_unblock(node)
    return re.sub(r"\s+", "", value).casefold()


def _unique_nodes(card: Tag, selector: str) -> list[Tag]:
    return [node for node in card.select(selector) if isinstance(node, Tag)]


def _parse_card(card: Tag, seed: str) -> CandidateAccount | None:
    all_status_nodes = _unique_nodes(card, _STATUS_SELECTORS)
    all_purchase_nodes = _unique_nodes(card, _PURCHASE_SELECTORS)
    status_nodes = [
        node
        for node in all_status_nodes
        if _normalized_node_value(node, "data-account-status") in _HEALTHY_VALUES
    ]
    purchase_nodes = [
        node
        for node in all_purchase_nodes
        if _normalized_node_value(node, "data-purchase-status") in _PURCHASE_VALUES
    ]
    explicit_status_nodes = [
        node
        for node in all_status_nodes
        if node.has_attr("data-account-status") or "account-status" in (node.get("class") or [])
    ]
    explicit_purchase_nodes = [
        node
        for node in all_purchase_nodes
        if node.has_attr("data-purchase-status") or "purchase-status" in (node.get("class") or [])
    ]
    if (
        len(status_nodes) != 1
        or len(purchase_nodes) != 1
        or len(explicit_status_nodes) > 1
        or len(explicit_purchase_nodes) > 1
    ):
        return None
    username_candidates = _unique_nodes(card, ".copy-btn[data-clipboard-text]") or _unique_nodes(
        card, "[data-account-value]"
    )
    password_candidates = _unique_nodes(card, ".copy-pass-btn[data-clipboard-text]") or _unique_nodes(
        card, "[data-password-ciphertext]"
    )
    if not password_candidates:
        username_ids = {id(node) for node in username_candidates}
        password_candidates = [
            node
            for node in _unique_nodes(card, ".password-row [data-clipboard-text]")
            if id(node) not in username_ids
        ]
    if len(username_candidates) != 1 or len(password_candidates) != 1:
        return None

    username_node = username_candidates[0]
    password_node = password_candidates[0]
    username_value = username_node.get("data-clipboard-text")
    username = (
        username_value.strip()
        if isinstance(username_value, str)
        else username_node.get_text(" ", strip=True)
    )
    ciphertext = password_node.get("data-clipboard-text") or password_node.get("data-password-ciphertext")
    if not _EMAIL_RE.fullmatch(username) or not isinstance(ciphertext, str):
        return None
    try:
        password = _decrypt_password(ciphertext, seed)
    except (ValueError, UnicodeError, binascii.Error, InvalidTag):
        return None
    if not password:
        return None
    return CandidateAccount(
        username=username,
        password=password,
        region="US",
        features=("shadowrocket_purchased", "source_qingfeng"),
    )


def _decrypt_password(ciphertext_b64: str, seed: str) -> str:
    ciphertext = base64.b64decode(ciphertext_b64, validate=True)
    if not ciphertext or len(ciphertext) % 16:
        raise ValueError("invalid ciphertext")
    key = hashlib.sha256(seed.encode("ascii")).digest()
    decryptor = Cipher(algorithms.AES(key), modes.CBC(key[:16])).decryptor()
    padded = decryptor.update(ciphertext) + decryptor.finalize()
    unpadder = padding.PKCS7(128).unpadder()
    plaintext = unpadder.update(padded) + unpadder.finalize()
    return plaintext.decode("utf-8", errors="strict")


def _deduplicate(records: list[CandidateAccount]) -> list[CandidateAccount]:
    unique: dict[str, CandidateAccount] = {}
    for record in records:
        unique.setdefault(record.username.casefold(), record)
    return list(unique.values())
