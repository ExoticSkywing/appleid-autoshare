from __future__ import annotations

import asyncio
import logging
import random
import time
from collections.abc import Callable, Iterable

from app.adapters.base import AdapterFetchError, BaseAdapter
from app.adapters.ikuuu_source import IkuuuSourceError
from app.adapters.qingfeng_aes import QingfengSourceError
from app.models import CandidateAccount, InternalAccount
from app.security import public_account_id
from app.services.store import RedisStore

logger = logging.getLogger("app.aggregation")
_DEFAULT_JITTER_RATIO = 0.15
_MIN_BACKOFF_SECONDS = 60.0
_MAX_BACKOFF_SECONDS = 300.0


def deduplicate_accounts(accounts: Iterable[InternalAccount]) -> list[InternalAccount]:
    unique: dict[str, InternalAccount] = {}
    for account in accounts:
        key = account.username.strip().lower()
        current = unique.get(key)
        if current is None or _freshness_timestamp(account) > _freshness_timestamp(current):
            unique[key] = account
    return sorted(unique.values(), key=lambda item: (-_freshness_timestamp(item), item.id))


def _freshness_timestamp(account: InternalAccount) -> int:
    return account.upstream_updated_at or account.last_synced_at


class AccountAggregator:
    def __init__(
        self,
        *,
        store: RedisStore,
        adapters: list[tuple[BaseAdapter, int]],
        id_secret: str,
        jitter_uniform: Callable[[float, float], float] | None = None,
    ) -> None:
        self.store = store
        self.adapters = adapters
        self.id_secret = id_secret
        self._jitter_uniform = jitter_uniform or random.SystemRandom().uniform
        self._tasks: list[asyncio.Task[None]] = []
        self._stopping = asyncio.Event()
        self._rebuild_lock = asyncio.Lock()

    def _normalize(
        self,
        records: list[CandidateAccount],
        fetched_at: int,
        *,
        source_alias: str | None = None,
    ) -> list[InternalAccount]:
        return [
            InternalAccount(
                id=public_account_id(record.username, self.id_secret),
                username=record.username,
                password=record.password,
                region=record.region,
                status="active",
                last_synced_at=fetched_at,
                features=list(record.features),
                upstream_updated_at=record.upstream_updated_at,
                relay_synced_at=record.relay_synced_at,
                source_alias=record.source_alias or source_alias,
            )
            for record in records
        ]

    async def poll_once(self, adapter: BaseAdapter) -> bool:
        try:
            records = await adapter.fetch_accounts()
            if not records:
                return False
            fetched_at = int(time.time())
            accounts = self._normalize(records, fetched_at, source_alias=adapter.alias)
            authoritative_expiries = [
                record.source_valid_until
                for record in records
                if record.source_valid_until is not None
            ]
            stored = await self.store.replace_source_slice(
                adapter.alias,
                fetched_at,
                accounts,
                source_valid_until=min(authoritative_expiries) if authoritative_expiries else None,
            )
            return stored
        except IkuuuSourceError as exc:
            logger.warning("poll_failed alias=%s result=%s", adapter.alias, exc.reason)
            return False
        except QingfengSourceError as exc:
            logger.warning("poll_failed alias=%s result=%s", adapter.alias, exc.reason)
            return False
        except (AdapterFetchError, ConnectionError, TimeoutError):
            logger.warning("poll_failed alias=%s result=failure", adapter.alias)
            return False
        except Exception:
            logger.error("poll_failed alias=%s result=internal_failure", adapter.alias)
            return False

    async def rebuild_pool(self, *, now: int | None = None) -> list[InternalAccount]:
        current = int(time.time()) if now is None else now
        async with self._rebuild_lock:
            all_accounts: list[InternalAccount] = []
            for adapter, _interval in self.adapters:
                source_slice = await self.store.get_fresh_source_slice(adapter.alias, now=current)
                if source_slice is not None:
                    all_accounts.extend(source_slice.accounts)
            return deduplicate_accounts(all_accounts)

    def _source_freshness_ceiling(self, alias: str) -> tuple[float, float] | None:
        settings = getattr(self.store, "settings", None)
        if settings is None:
            return None
        freshness_by_alias = {
            "reserve_d": float(settings.source_d_freshness_seconds),
            "qingfeng": float(settings.source_qingfeng_freshness_seconds),
        }
        freshness = freshness_by_alias.get(alias, float(settings.source_freshness_seconds))
        timeout = float(getattr(settings, "upstream_timeout_seconds", 8.0))
        return freshness, timeout

    def _compute_next_delay(
        self,
        alias: str,
        interval: int,
        consecutive_failures: int,
    ) -> float:
        jitter = float(self._jitter_uniform(-_DEFAULT_JITTER_RATIO, _DEFAULT_JITTER_RATIO))
        if consecutive_failures > 0:
            # 连续失败触发指数退避（60s -> 120s -> 240s -> 上限 300s）并叠加抖动防雪崩
            exponent = min(consecutive_failures - 1, 10)
            base_backoff = min(
                max(float(interval), _MIN_BACKOFF_SECONDS) * (2**exponent),
                _MAX_BACKOFF_SECONDS,
            )
            return min(_MAX_BACKOFF_SECONDS, max(1.0, base_backoff * (1.0 + jitter)))

        # 正常轮询执行 ±15% 抖动，同时限制不超过源新鲜度安全边界，避免缓存失效空窗
        delay = max(1.0, float(interval) * (1.0 + jitter))
        ceiling = self._source_freshness_ceiling(alias)
        if ceiling is not None:
            freshness, timeout = ceiling
            if freshness > 2.0:
                safe_upper = max(1.0, min(freshness - max(1.0, timeout), freshness * 0.9))
                delay = min(delay, safe_upper)
        return max(1.0, delay)

    async def _poll_loop(self, adapter: BaseAdapter, interval: int) -> None:
        consecutive_failures = 0
        while not self._stopping.is_set():
            succeeded = await self.poll_once(adapter)
            if succeeded:
                if consecutive_failures > 0:
                    logger.info(
                        "poll_recovered alias=%s previous_failures=%d",
                        adapter.alias,
                        consecutive_failures,
                    )
                consecutive_failures = 0
            else:
                consecutive_failures += 1
            delay = self._compute_next_delay(adapter.alias, interval, consecutive_failures)
            if not succeeded:
                logger.warning(
                    "poll_backoff alias=%s failures=%d next_delay_s=%.1f",
                    adapter.alias,
                    consecutive_failures,
                    delay,
                )
            try:
                await asyncio.wait_for(self._stopping.wait(), timeout=delay)
            except TimeoutError:
                continue

    def start(self) -> None:
        if self._tasks:
            return
        self._stopping.clear()
        for adapter, interval in self.adapters:
            self._tasks.append(
                asyncio.create_task(
                    self._poll_loop(adapter, interval),
                    name=f"poll-{adapter.alias}",
                )
            )

    async def stop(self) -> None:
        self._stopping.set()
        if self._tasks:
            await asyncio.gather(*self._tasks, return_exceptions=True)
        self._tasks.clear()
