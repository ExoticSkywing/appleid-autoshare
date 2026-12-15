from __future__ import annotations

import hashlib
import json
import secrets
import time
from typing import Any, Protocol

from app.config import Settings
from app.models import AggregatePool, InternalAccount, SourceSlice
from app.security import keyed_digest


class AsyncRedis(Protocol):
    async def get(self, name: str) -> Any: ...
    async def set(self, name: str, value: Any, **kwargs: Any) -> Any: ...
    async def sadd(self, name: str, *values: Any) -> Any: ...
    async def sismember(self, name: str, value: Any) -> Any: ...
    async def expire(self, name: str, seconds: int) -> Any: ...
    async def exists(self, name: str) -> Any: ...
    async def ping(self) -> Any: ...
    async def execute_command(self, *args: Any) -> Any: ...
    def pipeline(self, transaction: bool = True) -> Any: ...


class RedisStore:
    def __init__(self, redis: AsyncRedis, settings: Settings) -> None:
        self.redis = redis
        self.settings = settings

    def _key(self, *parts: str) -> str:
        return ":".join((self.settings.redis_prefix, *parts))

    def _state_digest(self, value: str, namespace: str) -> str:
        return keyed_digest(value, self.settings.state_hmac_secret, namespace)

    def _password_digest(self, password: str) -> str:
        return hashlib.sha256(password.strip().encode("utf-8")).hexdigest()[:16]

    async def ping(self) -> bool:
        return bool(await self.redis.ping())

    async def replace_source_slice(
        self,
        alias: str,
        fetched_at: int,
        accounts: list[InternalAccount],
        *,
        source_valid_until: int | None = None,
    ) -> bool:
        if not accounts:
            return False
        source_limits = {
            "reserve_d": (
                self.settings.source_d_freshness_seconds,
                self.settings.source_d_slice_ttl_seconds,
            ),
            "qingfeng": (
                self.settings.source_qingfeng_freshness_seconds,
                self.settings.source_qingfeng_slice_ttl_seconds,
            ),
        }
        freshness, diagnostic_ttl = source_limits.get(
            alias,
            (self.settings.source_freshness_seconds, self.settings.source_slice_ttl_seconds),
        )
        # If upstream provides an authoritative valid_until (e.g. iKuuu expire_time), respect it directly!
        # Do not artificially clamp it with freshness.
        if source_valid_until is not None and source_valid_until > fetched_at:
            valid_until = source_valid_until
        else:
            valid_until = fetched_at + freshness
        if valid_until <= fetched_at:
            return False
        payload = SourceSlice(
            source_alias=alias,
            fetched_at=fetched_at,
            valid_until=valid_until,
            accounts=accounts,
        ).model_dump_json()
        await self.redis.set(
            self._key("source", alias),
            payload,
            ex=diagnostic_ttl,
        )
        return True

    async def get_source_slice(self, alias: str) -> SourceSlice | None:
        raw = await self.redis.get(self._key("source", alias))
        if raw is None:
            return None
        try:
            return SourceSlice.model_validate_json(raw)
        except (ValueError, TypeError):
            return None

    async def get_fresh_source_slice(
        self,
        alias: str,
        *,
        now: int | None = None,
    ) -> SourceSlice | None:
        current = int(time.time()) if now is None else now
        parsed = await self.get_source_slice(alias)
        if parsed is None or parsed.fetched_at > current or parsed.valid_until <= current:
            return None
        return parsed

    async def build_fresh_pool(
        self,
        aliases: tuple[str, ...],
        *,
        now: int | None = None,
    ) -> AggregatePool | None:
        """Build a freshness-filtered view without extending stored TTLs."""
        current = int(time.time()) if now is None else now
        all_accounts: list[InternalAccount] = []
        for alias in aliases:
            source_slice = await self.get_fresh_source_slice(alias, now=current)
            if source_slice is not None:
                for account in source_slice.accounts:
                    # 兼容旧版未持久化 source_alias 的缓存切片
                    if account.source_alias is None:
                        account = account.model_copy(update={"source_alias": source_slice.source_alias})
                    all_accounts.append(account)
        if not all_accounts:
            return None

        unique: dict[str, InternalAccount] = {}
        for account in all_accounts:
            key = account.username.strip().lower()
            previous = unique.get(key)
            account_freshness = account.upstream_updated_at or account.last_synced_at
            previous_freshness = (
                previous.upstream_updated_at or previous.last_synced_at
                if previous is not None
                else -1
            )
            if previous is None or account_freshness > previous_freshness:
                unique[key] = account
        accounts = sorted(
            unique.values(),
            key=lambda item: (-(item.upstream_updated_at or item.last_synced_at), item.id),
        )
        return AggregatePool(
            updated_at=max(item.last_synced_at for item in accounts),
            accounts=accounts,
        )

    async def get_fresh_pool(self, *, now: int | None = None) -> AggregatePool | None:
        aliases_by_mode = {
            "all": (
                (("qingfeng",) if self.settings.source_qingfeng_enabled else ())
                + (("source_a",) if self.settings.source_a_enabled else ())
                + (("reserve_d",) if self.settings.source_d_enabled else ())
            ),
            "source_a_only": ("source_a",),
            "source_d_only": ("reserve_d",),
            "ikuuu_only": ("reserve_d",),
            "qingfeng_only": ("qingfeng",),
            "source_qingfeng_only": ("qingfeng",),
        }
        aliases = aliases_by_mode[self.settings.delivery_source_mode]
        return await self.build_fresh_pool(aliases, now=now)

    async def create_session(self, raw_session: str, *, now: int | None = None) -> str:
        digest = self._state_digest(raw_session, "session")
        payload = json.dumps({"created_at": int(time.time()) if now is None else now})
        await self.redis.set(
            self._key("session", digest),
            payload,
            ex=self.settings.session_ttl_seconds,
        )
        return digest

    async def session_digest_if_valid(self, raw_session: str | None) -> str | None:
        if not raw_session:
            return None
        digest = self._state_digest(raw_session, "session")
        if not await self.redis.exists(self._key("session", digest)):
            return None
        return digest

    async def create_ticket(self, session_digest: str, *, now: int | None = None) -> str:
        current = int(time.time()) if now is None else now
        raw_ticket = secrets.token_urlsafe(32)
        ticket_digest = self._state_digest(raw_ticket, "ticket")
        payload = json.dumps(
            {
                "session_digest": session_digest,
                "issued_at": current,
                "valid_until": current + self.settings.ticket_ttl_seconds,
            }
        )
        await self.redis.set(
            self._key("ticket", ticket_digest),
            payload,
            ex=self.settings.ticket_ttl_seconds,
        )
        return raw_ticket

    async def consume_ticket(
        self,
        raw_ticket: str,
        session_digest: str,
        *,
        now: int | None = None,
    ) -> bool:
        current = int(time.time()) if now is None else now
        ticket_digest = self._state_digest(raw_ticket, "ticket")
        raw = await self.redis.execute_command("GETDEL", self._key("ticket", ticket_digest))
        if isinstance(raw, bytes):
            raw = raw.decode()
        if not isinstance(raw, str):
            return False
        try:
            payload = json.loads(raw)
        except (TypeError, ValueError):
            return False
        if not isinstance(payload, dict) or payload.get("session_digest") != session_digest:
            return False
        issued_at = payload.get("issued_at")
        valid_until = payload.get("valid_until")
        return (
            type(issued_at) is int
            and type(valid_until) is int
            and issued_at <= current <= valid_until
        )

    async def mark_account_shown(
        self,
        session_digest: str,
        account_id: str,
        *,
        password: str = "",
    ) -> None:
        key = self._key("session-shown", session_digest)
        await self.redis.sadd(key, account_id)
        await self.redis.expire(key, self.settings.session_ttl_seconds)
        if password:
            pwd_digest = self._password_digest(password)
            await self.redis.set(
                self._key("session-account-pwd", session_digest, account_id),
                pwd_digest,
                ex=self.settings.session_ttl_seconds,
            )

    async def select_account_for_session(
        self,
        session_digest: str,
        accounts: list[InternalAccount],
        *,
        intent: str = "target_app",
        now: int | None = None,
    ) -> InternalAccount | None:
        del now
        ranked: list[tuple[int, int, int, int, str, InternalAccount]] = []
        for account in accounts:
            if await self.redis.sismember(self._key("session-shown", session_digest), account.id):
                continue
            pwd_digest = self._password_digest(account.password)
            raw_quality = await self.redis.get(self._key("account-quality", f"{account.id}:{pwd_digest}"))
            if raw_quality is None:
                raw_quality = await self.redis.get(self._key("account-quality", account.id))
            quality = raw_quality.decode() if isinstance(raw_quality, bytes) else raw_quality
            rank = {
                "shadowrocket_available": 0,
                "login_success": 1,
                None: 2,
                "shadowrocket_missing": 3,
                "login_failed": 4,
            }.get(quality, 1)

            # 仅保留三系严格优先级：qingfeng (0) > source_a (1) > reserve_d/ikuuu (2)
            # 优先使用内部 source_alias，未设置时兼容单元测试构造的 features 标记
            if account.source_alias == "qingfeng" or "source_qingfeng" in account.features:
                source_tier = 0
            elif account.source_alias == "source_a":
                source_tier = 1
            elif account.source_alias in {"reserve_d", "ikuuu"} or "source_ikuuu" in account.features:
                source_tier = 2
            elif "shadowrocket_purchased" in account.features:
                source_tier = 3
            else:
                source_tier = 4

            # 同源内部按用户意图与反馈质量排序，不再受跨源标签或旧版豁免逻辑干扰
            if intent == "target_app":
                intent_rank = {
                    "shadowrocket_available": 0,
                    "login_success": 1,
                    None: 2,
                    "shadowrocket_missing": 3,
                    "login_failed": 4,
                }.get(quality, 2)
            else:
                intent_rank = {
                    "shadowrocket_available": 0,
                    "login_success": 1,
                    "shadowrocket_missing": 2,
                    None: 3,
                    "login_failed": 4,
                }.get(quality, 3)
            ranked.append((source_tier, intent_rank, rank, -account.last_synced_at, account.id, account))
        if not ranked:
            return None
        ranked.sort(key=lambda item: (item[0], item[1], item[2], item[3], item[4]))
        return ranked[0][5]

    async def record_account_feedback(
        self,
        session_digest: str,
        account_id: str,
        result: str,
        *,
        now: int | None = None,
    ) -> bool:
        del now
        if result not in {"shadowrocket_available", "shadowrocket_missing", "login_success", "login_failed"}:
            return False
        shown_key = self._key("session-shown", session_digest)
        if not await self.redis.sismember(shown_key, account_id):
            return False
        once_key = self._key("session-feedback", session_digest, account_id)
        accepted = await self.redis.set(once_key, result, nx=True, ex=self.settings.session_ttl_seconds)
        if not accepted:
            return False

        # TTL strategy based on upstream sync freshness:
        # Success states persist longer (1 hour); failures expire quickly (matching source freshness window, 180s)
        # so when upstream updates or skew passes, it quickly unlocks.
        quality_ttl = 3600 if result in {"shadowrocket_available", "login_success"} else min(self.settings.source_freshness_seconds * 3, 180)

        # Retrieve password digest recorded when shown to scope feedback to specific password version
        pwd_digest = await self.redis.get(self._key("session-account-pwd", session_digest, account_id))
        if isinstance(pwd_digest, bytes):
            pwd_digest = pwd_digest.decode()

        if pwd_digest:
            await self.redis.set(
                self._key("account-quality", f"{account_id}:{pwd_digest}"),
                result,
                ex=quality_ttl,
            )
        # Also maintain base key with TTL
        await self.redis.set(self._key("account-quality", account_id), result, ex=quality_ttl)
        return True

    async def allow_request(
        self,
        bucket: str,
        identity: str,
        *,
        limit: int,
        window: int,
        now: int | None = None,
    ) -> bool:
        current = int(time.time()) if now is None else now
        window_number = current // window
        identity_digest = self._state_digest(identity, f"rate:{bucket}")[:32]
        key = self._key("rate", bucket, identity_digest, str(window_number))
        pipeline = self.redis.pipeline(transaction=True)
        pipeline.incr(key)
        pipeline.expire(key, window * 2)
        count, _ = await pipeline.execute()
        return int(count) <= limit

    async def allow_rate(
        self,
        bucket: str,
        identity: str,
        limit: int,
        *,
        now: int | None = None,
    ) -> bool:
        return await self.allow_request(
            bucket,
            identity,
            limit=limit,
            window=self.settings.rate_window_seconds,
            now=now,
        )
