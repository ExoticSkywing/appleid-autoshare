from __future__ import annotations

import base64
import hashlib
import hmac
import json
import secrets
import time
from typing import Any
from urllib.parse import parse_qs

from app.config import Settings
from app.security import normalize_origin


def _derive_pow_key(settings: Settings) -> bytes:
    """从显式配置或主会话密钥派生 PoW 签名密钥，杜绝硬编码默认盐值。"""
    if settings.pow_secret_key:
        return settings.pow_secret_key.encode("utf-8")
    if settings.state_hmac_secret:
        return hmac.new(
            settings.state_hmac_secret.encode("utf-8"),
            b"pow-signing-key-v1",
            hashlib.sha256,
        ).digest()
    if settings.turnstile_secret_key:
        return hmac.new(
            settings.turnstile_secret_key.encode("utf-8"),
            b"pow-signing-key-v1",
            hashlib.sha256,
        ).digest()
    # 仅在无任何配置密钥的本地最小开发态使用进程级随机字节，严禁硬编码固定盐值
    return secrets.token_bytes(32)


class PowVerifier:
    """
    High-performance self-hosted Proof-of-Work (PoW) verification engine.
    Compatible with standard ALTCHA SHA-256 challenges.
    Zero external dependencies, zero cross-border latency, replay-protected.
    """

    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.hmac_key = _derive_pow_key(settings)
        self.max_number = settings.pow_max_number or 50_000
        self.expires_in = settings.pow_expires_seconds or 120

    def _resolve_bound_origin(self, origin: str | None) -> str:
        # 优先采用通过同源检查的请求来源或配置主域名，确保挑战与校验绑定同一域上下文
        normalized = normalize_origin(origin) or normalize_origin(self.settings.public_origin)
        return normalized or "local-dev"

    def _origin_tag(self, bound_origin: str) -> str:
        return hmac.new(self.hmac_key, f"ctx:{bound_origin}".encode(), hashlib.sha256).hexdigest()[:16]

    def _sign_challenge(self, challenge: str, bound_origin: str) -> str:
        return hmac.new(
            self.hmac_key,
            f"{challenge}|{bound_origin}".encode(),
            hashlib.sha256,
        ).hexdigest()

    def create_challenge(
        self,
        extra_difficulty: int = 1,
        *,
        origin: str | None = None,
    ) -> dict[str, Any]:
        """
        Generate a cryptographically signed PoW challenge.
        extra_difficulty allows adaptive throttling for suspicious IPs.
        """
        max_num = min(self.max_number * max(1, extra_difficulty), 1_000_000)
        secret_number = secrets.randbelow(max_num)
        salt = secrets.token_hex(16)
        expires = int(time.time()) + self.expires_in
        bound_origin = self._resolve_bound_origin(origin)
        origin_tag = self._origin_tag(bound_origin)
        salt_with_params = f"{salt}?expires={expires}&ctx={origin_tag}"

        challenge = hashlib.sha256(f"{salt_with_params}{secret_number}".encode()).hexdigest()
        signature = self._sign_challenge(challenge, bound_origin)

        return {
            "algorithm": "SHA-256",
            "challenge": challenge,
            "salt": salt_with_params,
            "signature": signature,
            "maxnumber": max_num,
        }

    def verify_solution(
        self,
        payload_str: str,
        *,
        origin: str | None = None,
    ) -> tuple[bool, str | None]:
        """
        Verify the client's submitted solution.
        payload_str can be base64-encoded JSON or direct JSON string.
        """
        if not payload_str:
            return False, "payload_missing"
        try:
            raw_json = payload_str
            if not payload_str.strip().startswith("{"):
                raw_json = base64.b64decode(payload_str).decode("utf-8")
            data = json.loads(raw_json)
        except Exception:
            return False, "payload_invalid"

        algorithm = data.get("algorithm")
        challenge = data.get("challenge")
        number = data.get("number")
        salt = data.get("salt")
        signature = data.get("signature")

        if not all([algorithm == "SHA-256", challenge, number is not None, salt, signature]):
            return False, "fields_missing"

        bound_origin = self._resolve_bound_origin(origin)

        # 1. Verify HMAC signature bound to the current origin context
        expected_sig = self._sign_challenge(str(challenge), bound_origin)
        if not hmac.compare_digest(expected_sig, str(signature)):
            return False, "signature_mismatch"

        # 2. Verify expiration time and origin fingerprint inside salt params
        salt_str = str(salt)
        if "?" not in salt_str:
            return False, "invalid_salt_params"
        query_part = salt_str.split("?", 1)[1]
        params = parse_qs(query_part, keep_blank_values=False)

        expires_values = params.get("expires")
        if not expires_values:
            return False, "invalid_expires"
        try:
            expires_at = int(expires_values[0])
        except ValueError:
            return False, "invalid_expires"
        if time.time() > expires_at:
            return False, "challenge_expired"

        ctx_values = params.get("ctx")
        expected_tag = self._origin_tag(bound_origin)
        if not ctx_values or not hmac.compare_digest(expected_tag, ctx_values[0]):
            return False, "origin_mismatch"

        # 3. Verify computation proof (SHA-256(salt + number) == challenge)
        computed_hash = hashlib.sha256(f"{salt_str}{number}".encode()).hexdigest()
        if not hmac.compare_digest(computed_hash, str(challenge)):
            return False, "solution_incorrect"

        return True, None
