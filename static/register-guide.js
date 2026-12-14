"use strict";

(() => {
  const CHATWOOT_BASE_URL = "https://chatwoot.1yo.cc";
  const CHATWOOT_TOKEN = "Q9wXAArj8YYffyGiFVqgW7L9";

  // 异步挂载右下角 Chatwoot 客服气泡（严格独立初始化，避免使用内联脚本）
  function mountChatwootWidget() {
    const script = document.createElement("script");
    script.src = `${CHATWOOT_BASE_URL}/packs/js/sdk-v3.js`;
    script.async = true;
    script.onload = () => {
      if (window.chatwootSDK) {
        window.chatwootSDK.run({
          websiteToken: CHATWOOT_TOKEN,
          baseUrl: CHATWOOT_BASE_URL,
        });
      }
    };
    const firstScript = document.getElementsByTagName("script")[0];
    if (firstScript && firstScript.parentNode) {
      firstScript.parentNode.insertBefore(script, firstScript);
    } else {
      document.body.appendChild(script);
    }
  }

  const spotlightState = {
    timer: 0,
    outsideHandler: null,
    observer: null,
    chatwootBound: false,
  };

  function isChatwootOpen() {
    return Boolean(document.querySelector("#cw-widget-holder:not(.woot--hide), .woot-widget-holder:not(.woot--hide)"));
  }

  function clearHighlight() {
    document
      .querySelectorAll(".woot-widget-bubble")
      .forEach((node) => node.classList.remove("is-bubble-spotlighted"));
  }

  function hideSpotlight() {
    const el = document.getElementById("supportBubbleSpotlight");
    window.clearTimeout(spotlightState.timer);
    spotlightState.timer = 0;
    if (spotlightState.outsideHandler) {
      document.removeEventListener("pointerdown", spotlightState.outsideHandler, true);
      spotlightState.outsideHandler = null;
    }
    if (spotlightState.observer) {
      spotlightState.observer.disconnect();
      spotlightState.observer = null;
    }
    clearHighlight();
    if (el) el.classList.add("hidden");
  }

  // 统一聚光指引右下角客服气泡，不写入预设话术、不主动弹出聊天窗口
  function triggerSpotlight() {
    hideSpotlight();
    if (isChatwootOpen()) return;
    const el = document.getElementById("supportBubbleSpotlight");
    if (!el) return;
    el.classList.remove("hidden");
    document
      .querySelectorAll(".woot-widget-bubble:not(.woot--close)")
      .forEach((node) => node.classList.add("is-bubble-spotlighted"));

    if (!spotlightState.chatwootBound) {
      spotlightState.chatwootBound = true;
      window.addEventListener("chatwoot:opened", hideSpotlight);
    }

    if (typeof MutationObserver === "function") {
      spotlightState.observer = new MutationObserver(() => {
        if (isChatwootOpen()) hideSpotlight();
      });
      spotlightState.observer.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["class", "style"],
      });
    }

    window.requestAnimationFrame(() => {
      spotlightState.outsideHandler = (event) => {
        if (el.contains(event.target)) return;
        hideSpotlight();
      };
      document.addEventListener("pointerdown", spotlightState.outsideHandler, true);
    });

    spotlightState.timer = window.setTimeout(hideSpotlight, 10000);
    const status = document.getElementById("guideStatus");
    if (status) status.textContent = "请点击右下角客服图标即可开启对话，获取专属账号或使用指引。";
  }

  mountChatwootWidget();
  document.getElementById("guideSupportBtn")?.addEventListener("click", triggerSpotlight);
  document.getElementById("supportSpotlightClose")?.addEventListener("click", hideSpotlight);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") hideSpotlight();
  });
})();
