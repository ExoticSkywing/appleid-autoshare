from __future__ import annotations

import base64
import json
from app.config import Settings
from app.services.pow import PowVerifier


def test_pow_verifier_flow(settings: Settings) -> None:
    verifier = PowVerifier(settings)

    # 1. Create challenge
    challenge = verifier.create_challenge()
    assert challenge["algorithm"] == "SHA-256"
    assert "salt" in challenge
    assert "signature" in challenge
    assert "challenge" in challenge

    # 2. Solve challenge
    import hashlib
    salt = challenge["salt"]
    target = challenge["challenge"]
    max_num = challenge["maxnumber"]
    found_number = None
    for n in range(max_num + 1):
        if hashlib.sha256(f"{salt}{n}".encode()).hexdigest() == target:
            found_number = n
            break

    assert found_number is not None

    # 3. Verify valid solution
    payload = base64.b64encode(json.dumps({
        "algorithm": challenge["algorithm"],
        "challenge": challenge["challenge"],
        "number": found_number,
        "salt": challenge["salt"],
        "signature": challenge["signature"],
    }).encode()).decode()

    valid, err = verifier.verify_solution(payload)
    assert valid is True
    assert err is None

    # 4. Verify invalid solution
    invalid_payload = base64.b64encode(json.dumps({
        "algorithm": challenge["algorithm"],
        "challenge": challenge["challenge"],
        "number": found_number + 1,
        "salt": challenge["salt"],
        "signature": challenge["signature"],
    }).encode()).decode()

    invalid, err = verifier.verify_solution(invalid_payload)
    assert invalid is False
    assert err == "solution_incorrect"


def test_pow_verifier_binds_origin_and_eliminates_hardcoded_salt(settings: Settings) -> None:
    # 验证域名上下文强绑定且彻底清除硬编码默认盐值
    import hashlib
    from pathlib import Path

    pow_source = (Path(__file__).parents[1] / "app" / "services" / "pow.py").read_text(encoding="utf-8")
    assert "pow-default-secret-salt-398124" not in pow_source

    configured = settings.with_overrides(
        pow_secret_key="",
        turnstile_secret_key="",
        public_origin="https://appleid.example.invalid",
    )
    verifier = PowVerifier(configured)
    challenge = verifier.create_challenge(origin="https://appleid.example.invalid")
    assert "&ctx=" in challenge["salt"]

    salt = challenge["salt"]
    target = challenge["challenge"]
    found = next(
        n
        for n in range(challenge["maxnumber"] + 1)
        if hashlib.sha256(f"{salt}{n}".encode()).hexdigest() == target
    )
    payload = base64.b64encode(
        json.dumps(
            {
                "algorithm": challenge["algorithm"],
                "challenge": challenge["challenge"],
                "number": found,
                "salt": challenge["salt"],
                "signature": challenge["signature"],
            }
        ).encode()
    ).decode()

    # 同一规范化域名（大小写或默认端口归一化）应通过
    assert verifier.verify_solution(payload, origin="https://APPLEID.example.invalid:443") == (True, None)

    # 跨域名复用挑战或篡改 ctx 标签均应被拒绝
    ok, err = verifier.verify_solution(payload, origin="https://clone.example.invalid")
    assert ok is False
    assert err == "signature_mismatch"

    # 不配置任何静态密钥的本地开发态也不得回退到旧硬编码盐值，每次实例独立随机密钥
    ephemeral_a = PowVerifier(Settings(environment="development"))
    ephemeral_b = PowVerifier(Settings(environment="development"))
    assert ephemeral_a.hmac_key != ephemeral_b.hmac_key
