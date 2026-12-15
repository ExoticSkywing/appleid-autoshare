from __future__ import annotations

import re
from pathlib import Path

import pytest

from app.config import ConfigurationError, Settings


def test_production_rejects_test_mode_and_missing_required_configuration() -> None:
    with pytest.raises(ConfigurationError):
        Settings(environment="production", turnstile_test_mode=True).validated()
    with pytest.raises(ConfigurationError):
        Settings(environment="production", turnstile_test_mode=False).validated()


def test_pool_ttl_and_freshness_cannot_exceed_sixty_seconds(settings: Settings) -> None:
    with pytest.raises(ConfigurationError):
        settings.with_overrides(pool_ttl_seconds=61)
    with pytest.raises(ConfigurationError):
        settings.with_overrides(pool_freshness_seconds=61)


def test_environment_runtime_controls_are_not_silently_ignored(monkeypatch) -> None:
    values = {
        "APP_ENV": "development",
        "START_POLLERS": "false",
        "SOURCE_A_ENABLED": "false",
        "SOURCE_A_POLL_SECONDS": "31",
        "SOURCE_D_ENABLED": "true",
        "SOURCE_D_URL": "https://api.example.invalid/accounts",
        "SOURCE_D_COOKIE": "opaque-synthetic-cookie-d",
        "SOURCE_D_REFERER": "https://api.example.invalid/tutorial",
        "SOURCE_D_POLL_SECONDS": "302",
        "SOURCE_D_FRESHNESS_SECONDS": "303",
        "SOURCE_D_SLICE_TTL_SECONDS": "604",
        "SOURCE_QINGFENG_ENABLED": "true",
        "SOURCE_QINGFENG_URL": "https://feed.example.invalid/share/synthetic",
        "SOURCE_QINGFENG_REFERER": "https://portal.example.invalid/",
        "SOURCE_QINGFENG_POLL_SECONDS": "61",
        "SOURCE_QINGFENG_FRESHNESS_SECONDS": "91",
        "SOURCE_QINGFENG_SLICE_TTL_SECONDS": "181",
        # 兼容旧环境残留：下线源开关与空 URL 不得阻塞启动
        "SOURCE_B_URL": "",
        "SOURCE_C_ENABLED": "true",
        "SOURCE_APPLEAUTO_ENABLED": "true",
        "UPSTREAM_TIMEOUT_SECONDS": "9",
        "SOURCE_FRESHNESS_SECONDS": "42",
        "SOURCE_SLICE_TTL_SECONDS": "77",
        "POOL_TTL_SECONDS": "41",
        "POOL_FRESHNESS_SECONDS": "40",
        "SESSION_TTL_SECONDS": "321",
        "TICKET_TTL_SECONDS": "17",
        "RATE_WINDOW_SECONDS": "53",
        "COOKIE_NAME": "test-cookie",
        "PUBLIC_ORIGIN": "https://share.example.invalid",
    }
    for name, value in values.items():
        monkeypatch.setenv(name, value)
    settings = Settings.from_env()
    assert settings.source_a_enabled is False
    assert settings.source_a_interval_seconds == 31
    assert settings.source_d_enabled is True
    assert settings.source_d_interval_seconds == 302
    assert settings.source_d_freshness_seconds == 303
    assert settings.source_qingfeng_enabled is True
    assert settings.source_qingfeng_interval_seconds == 61
    assert settings.source_qingfeng_freshness_seconds == 91
    assert settings.source_qingfeng_slice_ttl_seconds == 181
    assert settings.upstream_timeout_seconds == 9
    assert settings.source_freshness_seconds == 42
    assert settings.source_slice_ttl_seconds == 77
    assert settings.pool_ttl_seconds == 41
    assert settings.pool_freshness_seconds == 40
    assert settings.session_ttl_seconds == 321
    assert settings.ticket_ttl_seconds == 17
    assert settings.rate_window_seconds == 53
    assert settings.cookie_name == "test-cookie"
    assert settings.public_origin == "https://share.example.invalid"


def test_deployment_template_only_declares_retained_three_sources() -> None:
    text = (Path(__file__).parents[1] / ".env.example").read_text(encoding="utf-8")
    source_keys = [
        line.split("=", 1)[0]
        for line in text.splitlines()
        if line.startswith("SOURCE_") and not line.startswith(("SOURCE_FRESHNESS_", "SOURCE_SLICE_"))
    ]
    assert not any(key.startswith(("SOURCE_B_", "SOURCE_C_", "SOURCE_APPLEAUTO_")) for key in source_keys)
    assert "SOURCE_A_ENABLED" in source_keys
    assert "SOURCE_A_URL" in source_keys
    assert "SOURCE_D_ENABLED" in source_keys
    assert "SOURCE_QINGFENG_ENABLED" in source_keys


def test_production_requires_origin_and_host_prefixed_cookie() -> None:
    base = Settings(
        environment="production",
        start_pollers=False,
        id_hmac_secret="i" * 32,
        state_hmac_secret="s" * 32,
        turnstile_site_key="site",
        turnstile_secret_key="secret",
        turnstile_expected_hostname="share.example.invalid",
        turnstile_expected_action="reveal",
        turnstile_verify_url="https://verify.example.invalid",
        turnstile_script_url="https://script.example.invalid/api.js",
    )
    with pytest.raises(ConfigurationError):
        base.validated()
    with pytest.raises(ConfigurationError):
        base.with_overrides(public_origin="https://share.example.invalid", cookie_name="plain")
    base.with_overrides(public_origin="https://share.example.invalid").validated()


def test_spa_uses_safe_dom_apis_and_has_no_ingestion_identifiers() -> None:
    script = (Path(__file__).parents[1] / "static" / "app.js").read_text(encoding="utf-8")
    assert "textContent" in script
    assert "innerHTML" not in script
    assert "source_a\"" not in script and "source_a'" not in script and "'source_a'" not in script
    assert "source_b\"" not in script and "source_b'" not in script and "'source_b'" not in script
    assert "data-clipboard-text" not in script


def test_turnstile_has_bounded_loading_and_recovery_contract() -> None:
    root = Path(__file__).parents[1]
    script = (root / "static" / "app.js").read_text(encoding="utf-8")
    markup = (root / "static" / "index.html").read_text(encoding="utf-8")

    assert "TURNSTILE_LOAD_TIMEOUT_MS = 12_000" in script
    assert "TURNSTILE_RETRY_LIMIT = 1" in script
    assert 'host.querySelector("iframe")' in script
    assert 'input[name="cf-turnstile-response"]' in script
    assert '"before-interactive-callback"' in script
    assert "MutationObserver" in script
    assert 'byId("credentialState").textContent = "等待你完成验证"' in script
    assert '"timeout-callback"' in script
    assert '"unsupported-callback"' in script
    assert "人机验证没有加载出来" in script
    assert "点击重新加载验证" in script
    assert 'id="turnstileLoading"' in markup
    assert 'id="verifyButton" class="primary-action gooey-action hidden"' in markup
    assert 'id="verifyActionHint"' not in markup


def test_novice_turnstile_is_gated_by_app_selection() -> None:
    root = Path(__file__).parents[1]
    script = (root / "static" / "app.js").read_text(encoding="utf-8")
    markup = (root / "static" / "index.html").read_text(encoding="utf-8")

    assert 'id="credential" class="credential hidden"' in markup
    assert 'id="safetyRule" class="safety-rule hidden"' in markup
    assert 'id="intentSummary" class="intent-summary hidden"' in markup
    assert "function startTurnstile()" in script
    assert "function stopTurnstile()" in script
    assert "function changeIntent()" in script
    select_intent = script.index("function selectIntent(intent)")
    start_turnstile = script.index("startTurnstile();", select_intent)
    next_function = script.index("function changeIntent()", select_intent)
    assert select_intent < start_turnstile < next_function


def test_login_result_uses_observable_account_page_evidence() -> None:
    root = Path(__file__).parents[1]
    script = (root / "static" / "app.js").read_text(encoding="utf-8")
    markup = (root / "static" / "index.html").read_text(encoding="utf-8")

    assert "核对 App Store 登录状态" in script
    assert "appstore-account-guide.png" in script
    assert "appstore-login-success-reference.jpg" in markup
    assert "正常 · 已显示账号" in markup

    assert 'data-login-result="success"' in markup
    assert 'data-result="login_failed"' in markup


def test_security_guide_and_copy_password_button_flow_contract() -> None:
    # 验证“复制密码”按钮位于安全提示勾选框正下方（</details> 之后）且具备完整解锁契约
    root = Path(__file__).parents[1]
    markup = (root / "static" / "index.html").read_text(encoding="utf-8")
    script = (root / "static" / "app.js").read_text(encoding="utf-8")
    theme_css = (root / "static" / "theme-jakub.css").read_text(encoding="utf-8")

    guide_start = markup.index('id="securityGuide"')
    guide_check = markup.index('id="securityGuideCheck"', guide_start)
    guide_end = markup.index("</details>", guide_check)
    entered_btn = markup.index('id="accountEnteredButton"')
    appstore_end = markup.index('id="securityGuide"')

    assert markup.index('id="appStoreInstruction"') < appstore_end
    assert guide_start < guide_check < guide_end < entered_btn

    assert "先长按上方确认，解锁复制密码" in script
    assert "已填好账号，复制密码" in script
    assert "motion-security-unlocked" in script
    assert "is-acknowledged" in script
    assert 'id="securityGuideHoldBtn"' in markup
    assert ".account-entered-action.motion-security-unlocked" in theme_css
    assert ".security-guide.is-acknowledged" in theme_css


def test_login_result_three_tier_hierarchy_and_asset_versions() -> None:
    # 验证登录状态三态层级结构（核心二选一 + 次级冷灰分区）、按钮契约及资源版本号递增
    root = Path(__file__).parents[1]
    markup = (root / "static" / "index.html").read_text(encoding="utf-8")
    script = (root / "static" / "app.js").read_text(encoding="utf-8")
    theme_css = (root / "static" / "theme-jakub.css").read_text(encoding="utf-8")

    primary_start = markup.index('class="result-primary-choices"')
    secondary_start = markup.index('class="result-secondary-choices"')
    assert primary_start < secondary_start

    success_btn = markup.index('data-login-result="success"', primary_start)
    failed_btn = markup.index('id="loginFailedBtn"', primary_start)
    unknown_btn = markup.index('id="unknownErrorBtn"', secondary_start)

    assert primary_start < success_btn < failed_btn < secondary_start < unknown_btn
    assert 'data-result="login_failed"' in markup
    assert 'data-result="shadowrocket_available"' in markup
    assert 'data-result="shadowrocket_missing"' in markup
    assert 'data-login-unknown-error id="unknownErrorBtn"' in markup
    assert 'id="restartButton"' in markup

    # 确认旧版 AppleAuto 交互节点与样式已完全清除
    for removed in ("appleautoActions", "restartConfirmActionSheet", "restartedAccounts"):
        assert removed not in markup
        assert removed not in script

    # 验证次级弱化分区样式及核心资产版本已更新
    assert ".result-secondary-choices" in theme_css
    assert ".result-secondary-divider" in theme_css
    assert "theme-jakub.css?v=20260920-84" in markup
    assert "holo-pack.css?v=20261211-8" in markup
    assert "holo-pack.js?v=20261211-7" in markup
    assert "app.js?v=20260920-62" in markup
    assert "sound.js?v=20260920-19" in markup


def test_second_tier_conversion_funnel_and_register_guide_contract() -> None:
    # 验证第二层转化漏斗收口、1:1 原版浅暖白摄影棚全息卡包、独立自注册教程页及零口令/零黑话红线契约
    root = Path(__file__).parents[1] / "static"
    index_html = (root / "index.html").read_text(encoding="utf-8")
    app_js = (root / "app.js").read_text(encoding="utf-8")
    holo_js = (root / "holo-pack.js").read_text(encoding="utf-8")
    holo_css = (root / "holo-pack.css").read_text(encoding="utf-8")
    guide_html = (root / "register-guide.html").read_text(encoding="utf-8")
    guide_js = (root / "register-guide.js").read_text(encoding="utf-8")
    theme_css = (root / "theme-jakub.css").read_text(encoding="utf-8")

    # 红线校验：全站静态资源不得出现任何口令提示、套餐黑话、旧抽屉残留、主动弹窗控制或 DOM 字符串注入
    forbidden_tokens = (
        "获取小火箭独享账号",
        "口令",
        "暗号",
        "白号",
        "礼品卡",
        "订阅链接",
        "底层风控",
        "不可抗力",
        "版本答案",
        "三件套",
        "dedicatedAccountActionSheet",
        "dedicatedContactActionSheet",
        "chatwoot.toggle",
        "innerHTML",
        "insertAdjacentHTML",
        "outerHTML",
    )
    for filename, content in (
        ("index.html", index_html),
        ("app.js", app_js),
        ("holo-pack.js", holo_js),
        ("holo-pack.css", holo_css),
        ("register-guide.html", guide_html),
        ("register-guide.js", guide_js),
        ("theme-jakub.css", theme_css),
    ):
        for token in forbidden_tokens:
            assert token not in content, f"{filename} 意外包含禁用标识: {token}"

    # 校验冗余废话块已从页面与交互逻辑清除
    assert "unknown-error-empathy" not in index_html
    assert "unknown-error-empathy" not in app_js
    assert "benefit-bundle-list" not in index_html
    assert "benefit-bundle-list" not in app_js
    assert "benefit-bundle" not in theme_css

    # 校验核对登录页保持极简：#resultStoreBar 与 #retryEmpathyBanner 永久强制隐藏
    assert 'id="resultStoreBar" class="result-store-bar hidden"' in index_html
    assert 'id="retryEmpathyBanner" class="retry-empathy-banner hidden"' in index_html
    assert 'storeBar.classList.add("hidden")' in app_js
    assert 'empathyBanner.classList.add("hidden")' in app_js
    assert 'storeBar.classList.remove("hidden")' not in app_js
    assert 'storeBar.classList.toggle("hidden"' not in app_js
    assert 'byId("resultStoreBar").classList.remove("hidden")' not in app_js
    assert 'byId("resultStoreBar").classList.toggle("hidden"' not in app_js

    # 校验 1:1 原版浅暖白摄影棚舞台、克莱因蓝卡袋、两幕节奏、卡袋印刷与底部微凸按钮契约
    assert "holo-studio-modal" in index_html
    assert 'data-holo-phase="pack"' in index_html
    assert 'id="holoStage"' in index_html
    assert 'id="holoRainbowCanvas"' in index_html
    assert index_html.index('id="holoRainbowCanvas"') < index_html.index('id="holoScene"')
    assert 'id="holoPack"' in index_html
    assert 'id="holoHit"' in index_html
    assert 'id="holoReplayBtn"' in index_html
    assert 'id="holoConfettiCanvas"' in index_html
    assert 'id="holoCaption"' in index_html
    assert "划开封条 ⟶" in index_html
    assert "专属礼遇" in index_html
    assert "内含 3 张卡" in index_html
    assert "一次到位" in index_html
    assert "横向划开顶部封条，或轻点卡袋撕开" in index_html
    assert "NO.03" in index_html
    assert "全套一次搞定 · 去点右下角客服 ↘" in index_html

    assert 'ASSET_BASE = "/assets/assets/holo"' in holo_js
    assert "专属账号" in holo_js
    assert "正版软件" in holo_js
    assert "连网直通" in holo_js
    assert "window.HoloPackModal" in holo_js
    assert "RelaySound" in holo_js
    assert "prefers-reduced-motion" in holo_js

    assert "--studio-bg: #e8e5df" in holo_css
    assert "--holo-pack: #2b3ff0" in holo_css
    assert 'url("/assets/assets/holo/svg/glitter.svg")' in holo_css
    assert 'url("/assets/assets/holo/svg/pouch-mask.svg")' in holo_css
    assert "@media (pointer: coarse)" in holo_css
    assert "@media (prefers-reduced-motion: reduce)" in holo_css

    # 校验从 holo-yashb 拷贝的 23 个原版 3D 立体角色与 SVG 蒙版文件全部落盘存在
    holo_assets = root / "assets" / "holo"
    expected_assets = [
        "svg/glitter.svg",
        "svg/pouch-mask.svg",
        "characters/blip/body.webp",
        "characters/blip/eye-left.webp",
        "characters/blip/eye-right.webp",
        "characters/blip/joy.webp",
        "characters/blip/mouth.webp",
        "characters/facet/body.webp",
        "characters/facet/eye-left.webp",
        "characters/facet/eye-right.webp",
        "characters/facet/joy.webp",
        "characters/facet/mouth.webp",
        "characters/nova/body.webp",
        "characters/nova/eye-left.webp",
        "characters/nova/eye-right.webp",
        "characters/nova/joy.webp",
        "characters/nova/mouth.webp",
        "characters/sparkle/body.webp",
        "characters/sparkle/eye-left.webp",
        "characters/sparkle/eye-right.webp",
        "characters/sparkle/mouth.webp",
        "characters/sparkle/ouch.webp",
        "characters/sparkle/sweat.webp",
    ]
    for rel_path in expected_assets:
        assert (holo_assets / rel_path).is_file(), f"缺少全息素材文件: {rel_path}"

    assert "HoloPackModal?.open" in app_js
    assert "HoloPackModal?.pause" in app_js
    assert "holopack:opened" in app_js
    assert "holoPackOpened" in app_js
    assert 'referrerPolicy: "same-origin"' in app_js

    # 防性能回归契约：校验全息引擎零 SVG 高斯模糊、rAF 热循环零同步回流、置顶热区与飞行态冻结策略
    assert "<feGaussianBlur" not in holo_js
    measure_body = holo_js[holo_js.index("function measure()") : holo_js.index("function fanOf(c)")]
    assert holo_js.count("offsetWidth") == measure_body.count("offsetWidth")
    assert holo_js.count("offsetHeight") == measure_body.count("offsetHeight")
    frame_start = holo_js.index("function frame(now)")
    frame_body = holo_js[frame_start : holo_js.index("requestAnimationFrame(frame);", frame_start)]
    spawn_body = holo_js[holo_js.index("function spawnCards(") : holo_js.index("function openPack(")]
    for hot_fn in (frame_body, spawn_body):
        assert "offsetWidth" not in hot_fn
        assert "offsetHeight" not in hot_fn
    assert "getBoundingClientRect" not in frame_body
    assert "is-flying" in holo_js
    assert ".holo-card.is-flying" in holo_css
    assert "touch-action: none;" in holo_css
    assert "inset: -32px -28px -18px -28px;" in holo_css
    assert "drop-shadow" not in holo_css[holo_css.index(".holo-lips") : holo_css.index(".holo-hit")]

    # 防 C 位轮换切位卡顿回归契约：校验零 --px/--py 渐变重绘、零 container-type、合成暗化遮罩及彩虹 Canvas 清屏节流
    for forbidden_perf_token in ("--px", "--py", "container-type", "cqw"):
        assert forbidden_perf_token not in holo_css
        assert forbidden_perf_token not in holo_js
    assert ".holo-foil-wrap" in holo_css
    assert ".holo-dim-layer" in holo_css
    assert "--fx" in holo_js and "--fy" in holo_js
    assert "rainbowCleared" in holo_js
    assert "syncStableFocusLayers" in holo_js
    assert "c.el.style.opacity" not in holo_js

    # 校验 C 位首次硬币快旋、物理微晃邀请、无框工艺微标、360° 周期显隐防穿模与三卡实体背印章契约
    assert "holo-flip-hint" not in holo_css
    assert "holo-flip-hint" not in holo_js
    assert "↻ 翻面" not in holo_js and "↻ 正面" not in holo_js
    assert ".holo-back-mark" in holo_css
    assert ".holo-card-back" in holo_css
    assert ".holo-card.is-back-shown .holo-card-face" in holo_css
    assert ".holo-card.is-back-shown .holo-card-pop" in holo_css
    assert ".holo-card.is-flip-visible .holo-card-back" in holo_css
    assert "backface-visibility: hidden;" in holo_css
    assert "-webkit-backface-visibility: hidden;" in holo_css
    assert "rotateY(180deg) translateZ(5.2px)" in holo_css
    assert "coinFlippedIds" in holo_js
    assert "c.coinSpin" in holo_js
    assert "c.peek" in holo_js
    assert "computeCoinSpinDeg" in holo_js
    assert "interruptCardSpin" in holo_js
    assert "normFlip > 88 && normFlip < 272" in holo_js
    assert "createElementNS" in holo_js
    assert '"holo-back-mark"' in holo_js
    assert '"is-back-shown"' in holo_js
    assert '"is-flip-visible"' in holo_js
    assert "sound.coinFlip(" in holo_js
    assert "sound.flip(" in holo_js
    assert "轻点卡片旋翻背面" in holo_js
    assert "轻点翻看背面" in holo_js
    assert "背面保障 · 轻点翻回正面，点空白处收起" in holo_js
    assert "独享认证 · 永久归属" in holo_js
    assert "正版直装 · 随时更新" in holo_js
    assert "免费附赠 · 装好即用" in holo_js

    # 校验精简大白话主触点与气泡聚光指引契约
    assert 'id="supportBubbleSpotlight"' in index_html
    assert "试了几次还是报错？换用专属账号" in index_html
    assert "一对一指引 · 几分钟一次搞定" in index_html
    assert '<button id="storeLink"' in index_html
    assert '<button id="emptyStoreLink"' in index_html
    assert '<button id="benefitModalShopLink"' in index_html
    assert 'href="/register-guide"' in index_html
    assert "function triggerSupportBubbleSpotlight()" in app_js

    # 校验独立自注册教程页引用一致版本、外部脚本、大白话说明及返回首页链接
    assert "theme-jakub.css?v=20260920-84" in guide_html
    assert "register-guide.js?v=20260920-3" in guide_html
    assert "苹果充值卡" in guide_html
    assert "一对一指引 · 几分钟一次搞定" in guide_html
    assert 'href="/"' in guide_html
    assert 'id="guideSupportBtn"' in guide_html
    assert 'id="supportBubbleSpotlight"' in guide_html
    assert "https://chatwoot.1yo.cc" in guide_js
    assert "sdk-v3.js" in guide_js

    # 防回归契约：校验隐藏全息模态框强制不可占位、矮屏零裁切、两幕按钮显隐与 Chatwoot 容器不包含破坏 fixed 的样式
    assert ".benefit-modal.holo-studio-modal.hidden" in holo_css
    assert "display: none !important;" in holo_css
    assert "max-height: none;" in holo_css
    assert "overflow: visible;" in holo_css
    assert '.benefit-modal.holo-studio-modal:not([data-holo-phase="spread"]) .holo-again-btn' in holo_css
    assert "line-height: 1.35;" in holo_css

    spotlight_start = theme_css.index("is-bubble-spotlighted")
    mobile_media_start = theme_css.index("@media (max-width: 720px)")
    mobile_media_end = theme_css.index("@layer jakub-theme", mobile_media_start)
    unlayered_bubble_css = re.sub(
        r"/\*.*?\*/",
        "",
        theme_css[spotlight_start:mobile_media_end],
        flags=re.S,
    )
    assert "body .woot-widget-bubble:not(.woot--close):not(.woot--hide)" in unlayered_bubble_css
    assert "transform" not in unlayered_bubble_css
    assert "filter" not in unlayered_bubble_css
    for holder_selector in ("#cw-bubble-holder", ".woot--bubble-holder", "#cw-widget-holder", ".woot-widget-holder"):
        assert holder_selector not in unlayered_bubble_css
