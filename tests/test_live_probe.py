from __future__ import annotations

import importlib.util
from pathlib import Path

import httpx
import pytest

SCRIPT = Path(__file__).parents[1] / "scripts" / "live_probe.py"


@pytest.mark.asyncio
async def test_live_probe_defaults_to_qingfeng_when_env_unset(monkeypatch: pytest.MonkeyPatch) -> None:
    spec = importlib.util.spec_from_file_location("live_probe_default", SCRIPT)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    monkeypatch.delenv("SOURCE_PROBE", raising=False)
    monkeypatch.setenv("SOURCE_QINGFENG_URL", "https://feed.example.invalid/share/synthetic")
    monkeypatch.setenv("SOURCE_QINGFENG_REFERER", "https://portal.example.invalid/")

    class FakeAdapter:
        def __init__(self, **kwargs):
            assert kwargs["alias"] == "qingfeng"

        async def fetch_accounts(self):
            class Record:
                username = "default@example.invalid"
                password = "synthetic-default-password"

            return [Record()]

    monkeypatch.setattr(module, "QingfengAesAdapter", FakeAdapter)
    result = await module.probe()
    assert result == {"classification": "ok", "account_count": 1}


@pytest.mark.asyncio
async def test_unsupported_source_probe_raises_configuration_error(monkeypatch: pytest.MonkeyPatch) -> None:
    spec = importlib.util.spec_from_file_location("live_probe_invalid", SCRIPT)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    monkeypatch.setenv("SOURCE_PROBE", "C")
    with pytest.raises(RuntimeError, match="unsupported SOURCE_PROBE"):
        await module.probe()


@pytest.mark.asyncio
async def test_source_d_probe_is_redacted_and_has_no_stable_account_hash(monkeypatch) -> None:
    spec = importlib.util.spec_from_file_location("live_probe_d", SCRIPT)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    secret = "opaque-probe-secret-d"
    monkeypatch.setenv("SOURCE_PROBE", "D")
    monkeypatch.setenv("SOURCE_D_URL", "https://api.example.invalid/accounts")
    monkeypatch.setenv("SOURCE_D_COOKIE", secret)
    monkeypatch.setenv("SOURCE_D_REFERER", "https://api.example.invalid/tutorial")
    original = module.IkuuuSourceAdapter

    def mocked_adapter(**kwargs):
        async def handler(request: httpx.Request) -> httpx.Response:
            assert request.headers["cookie"] == secret
            return httpx.Response(
                200,
                headers={"content-type": "application/json"},
                json={
                    "ret": 1,
                    "data": {
                        "ios_apple_id": "probe@example.invalid",
                        "ios_apple_id_password": "synthetic-password",
                        "expire_time": 2_000_000_900,
                    },
                },
            )

        kwargs["transport"] = httpx.MockTransport(handler)
        kwargs["now"] = lambda: 2_000_000_000
        return original(**kwargs)

    monkeypatch.setattr(module, "IkuuuSourceAdapter", mocked_adapter)
    result = await module.probe()
    rendered = str(result)
    assert result == {"classification": "ok", "account_count": 1}
    assert secret not in rendered
    assert "probe@example.invalid" not in rendered


@pytest.mark.asyncio
async def test_qingfeng_probe_is_redacted_and_has_only_classification_and_count(monkeypatch) -> None:
    spec = importlib.util.spec_from_file_location("live_probe_q", SCRIPT)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    monkeypatch.setenv("SOURCE_PROBE", "Q")
    monkeypatch.setenv("SOURCE_QINGFENG_URL", "https://feed.example.invalid/share/synthetic")
    monkeypatch.setenv("SOURCE_QINGFENG_REFERER", "https://portal.example.invalid/")

    class FakeAdapter:
        def __init__(self, **kwargs):
            assert kwargs["alias"] == "qingfeng"

        async def fetch_accounts(self):
            class Record:
                username = "probe@example.invalid"
                password = "synthetic-probe-password"

            return [Record()]

    monkeypatch.setattr(module, "QingfengAesAdapter", FakeAdapter)
    result = await module.probe()
    rendered = str(result)
    assert result == {"classification": "ok", "account_count": 1}
    assert "probe@example.invalid" not in rendered
    assert "synthetic-probe-password" not in rendered
