#!/usr/bin/env python3
"""Authorized, redacted reserve probe. Secrets are read only from the environment."""

from __future__ import annotations

import asyncio
import json
import os
import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[1]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from app.adapters.ikuuu_source import IkuuuSourceAdapter, IkuuuSourceError  # noqa: E402
from app.adapters.qingfeng_aes import QingfengAesAdapter, QingfengSourceError  # noqa: E402


def _required(name: str) -> str:
    value = os.getenv(name, "")
    if not value:
        raise RuntimeError(f"{name} is required")
    return value


async def probe() -> dict[str, object]:
    # 默认探测清风（Q），支持切换为 iKuuu（D）
    source_probe = os.getenv("SOURCE_PROBE", "Q").upper()
    if source_probe == "Q":
        adapter_q = QingfengAesAdapter(
            alias="qingfeng",
            url=_required("SOURCE_QINGFENG_URL"),
            referer=_required("SOURCE_QINGFENG_REFERER"),
            timeout_seconds=float(os.getenv("UPSTREAM_TIMEOUT_SECONDS", "8")),
            max_response_bytes=int(os.getenv("UPSTREAM_MAX_RESPONSE_BYTES", "1000000")),
        )
        try:
            accounts_q = await adapter_q.fetch_accounts()
        except QingfengSourceError as exc:
            return {"classification": exc.reason, "account_count": 0}
        return {"classification": "ok", "account_count": len(accounts_q)}
    if source_probe == "D":
        adapter_d = IkuuuSourceAdapter(
            alias="reserve_d",
            url=_required("SOURCE_D_URL"),
            cookie=_required("SOURCE_D_COOKIE"),
            referer=_required("SOURCE_D_REFERER"),
            timeout_seconds=float(os.getenv("UPSTREAM_TIMEOUT_SECONDS", "8")),
            max_response_bytes=int(os.getenv("UPSTREAM_MAX_RESPONSE_BYTES", "1000000")),
            unhealthy_markers=(),
        )
        try:
            accounts_d = await adapter_d.fetch_accounts()
        except IkuuuSourceError as exc:
            return {"classification": exc.reason, "account_count": 0}
        return {"classification": "ok", "account_count": len(accounts_d)}
    raise RuntimeError(f"unsupported SOURCE_PROBE: {source_probe}")


def main() -> int:
    try:
        print(json.dumps(asyncio.run(probe()), sort_keys=True))
    except (RuntimeError, ValueError):
        print(json.dumps({"classification": "configuration_error"}, sort_keys=True))
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
