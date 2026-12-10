"use strict";

const STORAGE_KEY = "aid-relay-state-v1";
const requestHeaders = {
  "Content-Type": "application/json",
  "X-Requested-With": "XMLHttpRequest",
};

const state = {
  config: null,
  token: "",
  account: null,
  purchaseLink: "",
  widgetId: null,
  busy: false,
  attempt: 1,
  copied: { username: false, password: false },
  usernameEntered: false,
  feedbackLocked: false,
  leftForAttempt: false,
  pendingAction: null,
  preflightAcknowledged: false,
  securityAcknowledged: false,
  preflightRevealed: false,
  securityRevealed: false,
  lightboxTrigger: null,
  dedicatedCompareReturn: false,
  pendingNoviceExitResult: "",
  signOutGuideOpened: false,
  toastTimer: null,
  mode: "novice", // 默认新手引导
  intent: "",
  verified: false,
  resultsVisible: false,
  unknownErrorStage: "",
  turnstileLoading: false,
  turnstileReady: false,
};

const byId = (id) => document.getElementById(id);
const views = ["bootView", "verifyView", "accountView", "successView", "emptyView"];
const resultButtons = () => document.querySelectorAll("[data-result]");
const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

function replayMotion(element, className = "motion-enter") {
  if (!element || motionQuery.matches) return;
  element.classList.remove(className);
  void element.offsetWidth;
  element.classList.add(className);
  window.setTimeout(() => element.classList.remove(className), 620);
}

function replayTextMotion(container) {
  if (!container || motionQuery.matches) return;
  container.classList.remove("motion-text-enter");
  void container.offsetWidth;
  container.classList.add("motion-text-enter");
  window.setTimeout(() => container.classList.remove("motion-text-enter"), 560);
}

function replayStepMotion(element) {
  replayMotion(element, "motion-step-complete");
}

function replayErrorMotion(element) {
  replayMotion(element, "motion-error");
}

function startPreflightErrorMotion() {
  const error = byId("accountPreflightError");
  const confirm = byId("accountPreflightCheck")?.closest(".preflight-confirm");
  [error, confirm].forEach((element) => {
    if (element) element.classList.remove("motion-preflight-error", "needs-attention");
  });
  void error?.offsetWidth;
  if (!motionQuery.matches) error?.classList.add("motion-preflight-error");
  confirm?.classList.add("needs-attention");
}

function syncDetailsMotion(details) {
  if (!details) return;
  details.dataset.motionOpen = String(details.open);
}

function setupDetailsMotion() {
  document.querySelectorAll("details").forEach((details) => {
    syncDetailsMotion(details);
    details.addEventListener("toggle", () => syncDetailsMotion(details));
  });
}

function announce(text) {
  byId("message").textContent = text;
}

function playSound(name) {
  try {
    if (window.RelaySound) window.RelaySound.play(name);
  } catch (_) {
    // 音频反馈为可选增强，绝不阻塞主流程
  }
}

function startHoldSound(durationMs = 1200) {
  try {
    if (window.RelaySound?.startHoldTone) window.RelaySound.startHoldTone(durationMs);
  } catch (_) {
    // 忽略蓄力音效异常
  }
}

function stopHoldSound() {
  try {
    if (window.RelaySound?.stopHoldTone) window.RelaySound.stopHoldTone();
  } catch (_) {
    // 忽略停止蓄力音效异常
  }
}

// 懒加载全屏无阻挡 GPU 特效容器（z-index: 55），彻底破框绽放且不引发布局滚动
function getAuraFxLayer() {
  let layer = document.getElementById("auraFxLayer");
  if (!layer) {
    layer = document.createElement("div");
    layer.id = "auraFxLayer";
    layer.className = "aura-fx-layer";
    layer.setAttribute("aria-hidden", "true");
    document.body.appendChild(layer);
  }
  return layer;
}

// 在顶层叠加层按实时视口坐标渲染纯正圆形羽化光涟漪与三档星芒粒子
function spawnAuraBurst(
  targetOrRect,
  { count = 13, minRadius = 55, maxRadius = 115, waveMode = "copy", spreadRect = false, rippleCenter = null } = {}
) {
  if (motionQuery.matches || !targetOrRect) return;
  const targetEl = targetOrRect instanceof Element ? targetOrRect : null;
  const rect = targetEl ? targetEl.getBoundingClientRect() : targetOrRect;
  if (!rect || (rect.width === 0 && rect.height === 0)) return;

  const layer = getAuraFxLayer();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const rCx = rippleCenter ? rippleCenter.x : cx;
  const rCy = rippleCenter ? rippleCenter.y : cy;

  const createCircleRipple = (className, sizePx, ttlMs) => {
    const ripple = document.createElement("span");
    ripple.className = `aura-circle-ripple ${className}`;
    ripple.style.left = `${rCx.toFixed(1)}px`;
    ripple.style.top = `${rCy.toFixed(1)}px`;
    ripple.style.width = `${sizePx}px`;
    ripple.style.height = `${sizePx}px`;
    layer.appendChild(ripple);
    window.setTimeout(() => ripple.remove(), ttlMs);
  };

  if (waveMode === "hold") {
    // 以正圆能量核为中心扩散双层纯正圆形柔光涟漪（980ms + 延迟余波 1220ms）
    createCircleRipple("is-primary", 320, 1050);
    createCircleRipple("is-aftershock", 420, 1440);
  } else if (waveMode === "copy") {
    // 复制触点轻柔正圆羽化涟漪（820ms）
    createCircleRipple("is-copy-ripple", 200, 880);
  }

  const safeCount = Math.max(1, count);
  const cleanupMs = waveMode === "hold" ? 1550 : 1240;
  for (let index = 0; index < safeCount; index += 1) {
    const spark = document.createElement("span");
    const kind = index % 3 === 0 ? "aura-spark-lg" : index % 3 === 1 ? "aura-spark-md" : "aura-spark-ember";
    spark.className = `aura-spark ${kind}`;
    // 使用带微调的确定性分布保证圆周覆盖均匀且富含自然随机层次感
    const jitter = ((index * 37) % 100) / 100;
    const angle = (Math.PI * 2 * index) / safeCount + (jitter - 0.5) * 0.42;
    const originX = spreadRect ? rect.left + rect.width * (0.06 + 0.88 * ((index + 0.5) / safeCount)) : cx;
    const originY = spreadRect ? cy + ((index % 2 === 0 ? -1 : 1) * rect.height * (0.18 + jitter * 0.24)) : cy;
    const dist = minRadius + (maxRadius - minRadius) * ((0.22 + jitter * 0.78));
    const tx = Math.cos(angle) * dist;
    const ty = Math.sin(angle) * dist - 8;
    const baseDur = waveMode === "hold" ? 1050 + Math.round(jitter * 400) : 900 + Math.round(jitter * 250);
    const delay = waveMode === "hold" ? (index % 5) * 28 : (index % 4) * 20;

    spark.style.setProperty("--x", `${originX.toFixed(1)}px`);
    spark.style.setProperty("--y", `${originY.toFixed(1)}px`);
    spark.style.setProperty("--tx", `${tx.toFixed(1)}px`);
    spark.style.setProperty("--ty", `${ty.toFixed(1)}px`);
    spark.style.setProperty("--scale", (0.85 + jitter * 0.45).toFixed(2));
    spark.style.setProperty("--dur", `${baseDur}ms`);
    spark.style.setProperty("--delay", `${delay}ms`);
    layer.appendChild(spark);
    window.setTimeout(() => spark.remove(), cleanupMs);
  }
}

// 蓄满瞬间在按钮内部打出翠白核闪、双道斜切扫光，并以正圆能量核为中心扩散柔光涟漪与星芒粒子
function triggerHoldReleaseBurst(holdBtn) {
  if (motionQuery.matches || !holdBtn) return;
  const mask = holdBtn.querySelector(".security-hold-fill-mask") || holdBtn;
  const flash = document.createElement("span");
  flash.className = "security-hold-flash";
  flash.setAttribute("aria-hidden", "true");
  mask.appendChild(flash);
  window.setTimeout(() => flash.remove(), 260);

  const doubleSweep = document.createElement("span");
  doubleSweep.className = "aura-cleave-sweep is-double-cleave";
  doubleSweep.setAttribute("aria-hidden", "true");
  mask.appendChild(doubleSweep);
  window.setTimeout(() => doubleSweep.remove(), 1000);

  const ringEl = holdBtn.querySelector(".security-hold-ring");
  const ringRect = ringEl ? ringEl.getBoundingClientRect() : null;
  const rippleCenter = ringRect
    ? { x: ringRect.left + ringRect.width / 2, y: ringRect.top + ringRect.height / 2 }
    : null;

  spawnAuraBurst(holdBtn, {
    count: 19,
    minRadius: 70,
    maxRadius: 150,
    waveMode: "hold",
    spreadRect: true,
    rippleCenter,
  });
}

// 复制成功统一斜切激光流光（680ms）与顶层破框微粒爆发反馈
function triggerCopyCleaveEffect(button, { particleAnchorRect = null } = {}) {
  if (motionQuery.matches) return;
  const field = button?.closest?.(".credential-field") || null;
  const cleaveHost = field || button;
  if (cleaveHost) {
    cleaveHost.classList.remove("is-aura-cleaving");
    void cleaveHost.offsetWidth;
    cleaveHost.classList.add("is-aura-cleaving");
    const sweep = document.createElement("span");
    sweep.className = "aura-cleave-sweep is-copy-cleave";
    sweep.setAttribute("aria-hidden", "true");
    cleaveHost.appendChild(sweep);
    window.setTimeout(() => {
      sweep.remove();
      cleaveHost.classList.remove("is-aura-cleaving");
    }, 740);
  }
  if (button && button !== cleaveHost) {
    button.classList.remove("is-aura-cleaving");
    void button.offsetWidth;
    button.classList.add("is-aura-cleaving");
    window.setTimeout(() => button.classList.remove("is-aura-cleaving"), 720);
  }
  const anchor = particleAnchorRect || button;
  if (anchor) {
    spawnAuraBurst(anchor, {
      count: 13,
      minRadius: 55,
      maxRadius: 115,
      waveMode: "copy",
      spreadRect: false,
    });
  }
}

function hideCopyConfirmation() {
  window.clearTimeout(state.toastTimer);
  state.toastTimer = null;
  byId("copyToast").classList.add("hidden");
  byId("copyToast").classList.remove("is-visible");
}

function showCopyConfirmation(text, sourceButton = null) {
  const toast = byId("copyToast");
  byId("copyToastText").textContent = text;
  toast.classList.remove("hidden", "is-visible");
  void toast.offsetWidth;
  toast.classList.add("is-visible");
  if (sourceButton) {
    sourceButton.classList.remove("is-confirming");
    void sourceButton.offsetWidth;
    sourceButton.classList.add("is-confirming");
    window.setTimeout(() => sourceButton.classList.remove("is-confirming"), 850);
  }
  if (navigator.vibrate) navigator.vibrate(18);
  playSound("copy");
  window.clearTimeout(state.toastTimer);
  // 底部确认浮条停留约 3.2 秒，确保用户清晰感知“复制成功”又不长时间遮挡底栏
  state.toastTimer = window.setTimeout(() => {
    toast.classList.add("hidden");
    toast.classList.remove("is-visible");
  }, 3200);
  announce(text);
}

function saveSession() {
  try {
    if (!state.account) {
      sessionStorage.removeItem(STORAGE_KEY);
      return;
    }
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({
      account: state.account,
      purchaseLink: state.purchaseLink,
      attempt: state.attempt,
      copied: state.copied,
      usernameEntered: state.usernameEntered,
      preflightAcknowledged: state.preflightAcknowledged,
      preflightRevealed: state.preflightRevealed,
      securityAcknowledged: state.securityAcknowledged,
      securityRevealed: state.securityRevealed,
      pendingNoviceExitResult: state.pendingNoviceExitResult,
      signOutGuideOpened: state.signOutGuideOpened,
      feedbackLocked: state.feedbackLocked,
      intent: state.intent,
      loginSucceeded: state.loginSucceeded,
      resultsVisible: state.resultsVisible,
      unknownErrorStage: state.unknownErrorStage,
    }));
  } catch (_) {
    // The current page remains fully usable when sessionStorage is unavailable.
  }
}

function clearSession() {
  try { sessionStorage.removeItem(STORAGE_KEY); } catch (_) { /* no-op */ }
}

function restoreSession() {
  try {
    const payload = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || "null");
    if (!payload || !payload.account || !payload.account.id || !payload.account.username || !payload.account.password) {
      return false;
    }
    state.account = payload.account;
    state.purchaseLink = typeof payload.purchaseLink === "string" ? payload.purchaseLink : "";
    state.attempt = Number.isInteger(payload.attempt) && payload.attempt > 0 ? payload.attempt : 1;
    state.copied = {
      username: Boolean(payload.copied && payload.copied.username),
      password: Boolean(payload.copied && payload.copied.password),
    };
    state.usernameEntered = Boolean(payload.usernameEntered) || Boolean(state.copied.password);
    state.preflightAcknowledged = Boolean(payload.preflightAcknowledged);
    state.preflightRevealed = Boolean(payload.preflightRevealed) && Boolean(state.copied.username) || state.preflightAcknowledged;
    state.securityAcknowledged = Boolean(payload.securityAcknowledged);
    state.securityRevealed = Boolean(payload.securityRevealed) && Boolean(state.copied.username) && !Boolean(state.copied.password) || state.securityAcknowledged;
    state.pendingNoviceExitResult = ["shadowrocket_available", "shadowrocket_missing", "login_success"].includes(payload.pendingNoviceExitResult) ? payload.pendingNoviceExitResult : "";
    state.signOutGuideOpened = Boolean(payload.signOutGuideOpened);
    state.feedbackLocked = Boolean(payload.feedbackLocked);
    state.intent = payload.intent === "other_app" ? "other_app" : (payload.intent === "expert" ? "expert" : "target_app");
    state.mode = state.intent === "expert" ? "expert" : "novice";
    state.loginSucceeded = Boolean(payload.loginSucceeded);
    state.resultsVisible = Boolean(payload.resultsVisible);
    state.unknownErrorStage = ["video", "fallback"].includes(payload.unknownErrorStage) ? payload.unknownErrorStage : "";
    updateIntentUI();
    showAccount(state.account, { restored: true, feedbackLocked: state.feedbackLocked, resultsVisible: state.resultsVisible, unknownErrorStage: state.unknownErrorStage });
    if (state.pendingNoviceExitResult && state.mode === "novice") {
      const pendingResult = state.pendingNoviceExitResult;
      showNoviceExitGate(pendingResult, { restored: true });
    } else if (state.resultsVisible) {
      showResultChoices();
      if (state.unknownErrorStage === "fallback") {
        window.setTimeout(showDedicatedAccountSheet, 0);
      }
    }
    return true;
  } catch (_) {
    clearSession();
    return false;
  }
}

async function jsonRequest(path, options = {}) {
  const response = await fetch(path, {
    credentials: "same-origin",
    cache: "no-store",
    ...options,
    headers: { ...requestHeaders, ...(options.headers || {}) },
  });

  let payload = null;
  if (response.status !== 204) {
    try { payload = await response.json(); } catch (_) { payload = null; }
  }
  if (!response.ok) {
    const error = new Error(`request_failed_${response.status}`);
    error.status = response.status;
    error.code = payload && payload.error ? payload.error.code : "request_failed";
    throw error;
  }
  return payload;
}

function loadScript(url) {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${CSS.escape(url)}"]`);
    if (existing) {
      if (window.turnstile || existing.dataset.loaded === "true") {
        resolve();
        return;
      }
      existing.addEventListener("load", resolve, { once: true });
      existing.addEventListener("error", reject, { once: true });
      return;
    }
    const script = document.createElement("script");
    script.src = url;
    script.async = true;
    script.defer = true;
    script.addEventListener("load", () => {
      script.dataset.loaded = "true";
      resolve();
    }, { once: true });
    script.addEventListener("error", () => {
      script.remove();
      reject(new Error("script_load_failed"));
    }, { once: true });
    document.head.appendChild(script);
  });
}

const TURNSTILE_LOAD_TIMEOUT_MS = 12_000;
const TURNSTILE_RETRY_LIMIT = 1;
let turnstileLoadTimer = null;
let turnstileRetryCount = 0;
let turnstileFrameObserver = null;

function clearTurnstileLoadTimer() {
  if (turnstileLoadTimer !== null) {
    window.clearTimeout(turnstileLoadTimer);
    turnstileLoadTimer = null;
  }
}

function clearTurnstileFrameObserver() {
  if (turnstileFrameObserver) {
    turnstileFrameObserver.disconnect();
    turnstileFrameObserver = null;
  }
}

function removeTurnstileLoading() {
  byId("turnstileLoading")?.remove();
}

function resetTurnstileHost() {
  clearTurnstileLoadTimer();
  const host = byId("turnstileWidget");
  host.replaceChildren();
  const loading = document.createElement("div");
  loading.id = "turnstileLoading";
  loading.className = "turnstile-loading";
  loading.setAttribute("role", "status");
  const spinner = document.createElement("span");
  spinner.setAttribute("aria-hidden", "true");
  const copy = document.createElement("p");
  copy.textContent = "正在加载人机验证…";
  loading.append(spinner, copy);
  host.appendChild(loading);
}

let turnstileFailureCount = 0;

function showTurnstileFailure(title, detail) {
  clearTurnstileLoadTimer();
  clearTurnstileFrameObserver();
  state.token = "";
  state.turnstileLoading = false;
  state.turnstileReady = false;
  removeTurnstileLoading();
  updateVerifyAction();
  turnstileFailureCount += 1;
  byId("credentialState").textContent = "验证组件未连接";

  let failDetail = detail;
  if (turnstileFailureCount >= 1) {
    failDetail = "验证加载较慢，建议切换为【移动蜂窝网络】后再试。";
  }

  showRecovery(title, failDetail, () => startTurnstile(), "重新加载验证");
}

function watchTurnstileProgress() {
  clearTurnstileLoadTimer();
  clearTurnstileFrameObserver();
  const host = byId("turnstileWidget");
  const markTurnstileReady = () => {
    const responseField = host.querySelector('input[name="cf-turnstile-response"]');
    const providerRoot = responseField?.closest("#turnstileWidget > div");
    if (!host.querySelector("iframe") && !providerRoot) return false;
    clearTurnstileLoadTimer();
    clearTurnstileFrameObserver();
    removeTurnstileLoading();
    state.turnstileLoading = false;
    state.turnstileReady = true;
    byId("credentialState").textContent = "等待你完成验证";
    updateVerifyAction();
    return true;
  };
  if (markTurnstileReady()) return;
  turnstileFrameObserver = new MutationObserver(() => markTurnstileReady());
  turnstileFrameObserver.observe(host, { childList: true, subtree: true });
  turnstileLoadTimer = window.setTimeout(() => {
    if (state.token) return;
    if (markTurnstileReady()) return;
    if (turnstileRetryCount < TURNSTILE_RETRY_LIMIT && window.turnstile && state.widgetId !== null) {
      turnstileRetryCount += 1;
      window.turnstile.reset(state.widgetId);
      watchTurnstileProgress();
      return;
    }
    if (state.widgetId !== null && window.turnstile) {
      try { window.turnstile.remove(state.widgetId); } catch (_) {}
      state.widgetId = null;
    }
    showTurnstileFailure(
      "人机验证没有加载出来",
      "点击重新加载验证；仍未出现时，再刷新页面。",
    );
  }, TURNSTILE_LOAD_TIMEOUT_MS);
}

function setPhase(phase, viewId) {
  const previousView = views.find((id) => !byId(id).classList.contains("hidden"));
  document.documentElement.dataset.phase = phase;
  document.body.dataset.phase = phase;
  byId("relayStage").dataset.phase = phase;
  views.forEach((id) => byId(id).classList.toggle("hidden", id !== viewId));
  const activeView = byId(viewId);
  if (previousView !== viewId) {
    window.requestAnimationFrame(() => {
      replayMotion(activeView, "motion-phase-enter");
      replayTextMotion(activeView);
    });
  }
  const labels = {
    boot: "安全通道准备中",
    verify: "等待访问验证",
    loading: "正在获取账号",
    ready: "账号已准备好",
    replacing: "正在更换账号",
    success: "本次流程已完成",
    empty: "共享账号已用尽",
    error: "操作需要重试",
  };
  byId("headerState").textContent = labels[phase] || labels.boot;
  byId("credential").setAttribute("aria-busy", ["boot", "loading", "replacing"].includes(phase) ? "true" : "false");
}

function runScanner() {
  const credential = byId("credential");
  credential.classList.remove("is-scanning");
  void credential.offsetWidth;
  credential.classList.add("is-scanning");
  window.setTimeout(() => credential.classList.remove("is-scanning"), 780);
}

function updateVerifyAction() {
  const button = byId("verifyButton");
  const label = byId("verifyButtonLabel");
  const onVerifyView = !state.account && document.body.dataset.phase === "verify";
  const isExpert = state.mode === "expert";
  const showButton = state.busy || Boolean(state.token);
  const blocked = state.busy;
  button.classList.toggle("hidden", !showButton);
  button.classList.toggle("is-blocked", blocked);
  button.setAttribute("aria-disabled", String(blocked));
  label.textContent = state.busy ? "正在获取账号" : (isExpert ? "获取账号（极速）" : "获取账号");
  byId("turnstileWidget").classList.toggle("hidden", Boolean(state.account));

  if (!onVerifyView) return;
  if (state.busy) {
    byId("credentialState").textContent = "正在分配账号";
    byId("verifyTitle").textContent = "正在获取账号";
    byId("verifyHint").textContent = "请保持页面打开，很快就好。";
    return;
  }
  if (state.token && (isExpert || state.intent)) {
    byId("credentialState").textContent = "验证已通过";
    byId("verifyTitle").textContent = isExpert ? "老玩家极速通道" : "可以获取账号";
    byId("verifyHint").textContent = isExpert ? "验证已完成，点击下方按钮直接获取账号。" : "目标与验证都已完成，点击下方按钮获取账号。";
    byId("headerState").textContent = "验证已通过";
    byId("statusLight").classList.add("is-ready");
  } else if (isExpert || state.intent) {
    byId("credentialState").textContent = state.turnstileReady ? "等待你完成验证" : "正在加载人机验证";
    byId("verifyTitle").textContent = isExpert ? "老玩家极速通道" : "完成访问验证";
    byId("verifyHint").textContent = "验证完成后即可直接获取账号。";
    byId("headerState").textContent = "等待访问验证";
    byId("statusLight").classList.remove("is-ready");
  }
}

function setBusy(busy) {
  state.busy = busy;
  updateVerifyAction();
  document.querySelectorAll("[data-login-result], [data-result], [data-login-unknown-error], .unknown-error-actions button").forEach((button) => {
    button.disabled = busy || state.feedbackLocked || !state.copied.password;
  });
  document.querySelectorAll("[data-copy]").forEach((button) => { button.setAttribute("aria-disabled", String(busy)); });
}

function hideRecovery() {
  byId("recoveryPanel").classList.add("hidden");
  state.pendingAction = null;
}

function showRecovery(title, text, action, actionLabel = "重试") {
  byId("recoveryTitle").textContent = title;
  byId("recoveryText").textContent = text;
  byId("retryButton").textContent = actionLabel;
  byId("recoveryPanel").classList.remove("hidden");
  replayErrorMotion(byId("recoveryPanel"));
  state.pendingAction = action;
  if (!state.account) {
    document.documentElement.dataset.phase = "error";
    document.body.dataset.phase = "error";
  }
}

function updateIntentUI() {
  const isExpert = state.mode === "expert";
  const selectionComplete = isExpert || Boolean(state.intent);
  const hasAccount = Boolean(state.account);
  document.body.dataset.mode = state.mode;
  document.querySelectorAll(".mode-switch [data-mode]").forEach((btn) => {
    const active = btn.dataset.mode === state.mode;
    btn.classList.toggle("is-selected", active);
    btn.setAttribute("aria-selected", String(active));
  });
  document.querySelectorAll(".page-flow-progress").forEach((el) => {
    el.classList.toggle("hidden", isExpert || !hasAccount);
  });
  byId("safetyRule").classList.toggle("hidden", !hasAccount);
  byId("credential").classList.toggle("hidden", !selectionComplete && !hasAccount);
  byId("intentPanel").classList.toggle("hidden", isExpert || Boolean(state.account));
  const showIntentSummary = !isExpert && Boolean(state.intent) && !hasAccount;
  byId("intentPrompt").classList.toggle("hidden", showIntentSummary);
  byId("intentOptions").classList.toggle("hidden", showIntentSummary);
  byId("intentSummary").classList.toggle("hidden", !showIntentSummary);
  byId("intentSummaryLabel").textContent = state.intent === "other_app" ? "其他应用" : "小火箭（Shadowrocket）";
  document.querySelectorAll("[data-intent]").forEach((button) => {
    const selected = !isExpert && button.dataset.intent === state.intent;
    button.setAttribute("aria-pressed", String(selected));
    button.classList.toggle("is-selected", selected);
  });
  byId("intentPanel").classList.toggle("is-locked", Boolean(state.account));
  document.querySelectorAll("[data-intent], .mode-switch [data-mode]").forEach((button) => { button.disabled = Boolean(state.account); });
  updateVerifyAction();
}

function selectMode(mode) {
  if (state.account || state.busy) return;
  state.mode = mode === "expert" ? "expert" : "novice";
  state.intent = state.mode === "expert" ? "expert" : "";
  try { localStorage.setItem("autoshare_mode", state.mode); } catch (_) {}
  updateIntentUI();
  const modeSwitch = document.querySelector(".mode-switch");
  replayMotion(modeSwitch, "motion-mode-switch");
  playSound("mode");
  replayMotion(byId("intentPanel"), "motion-panel-enter");
  updateVerifyAction();
  if (state.mode === "expert") {
    startVerification();
  } else {
    // 静默预加载，不销毁组件
    if (!state.token && !state.turnstileLoading && !state.turnstileReady) {
      startVerification();
    }
  }
  if (state.token && state.mode === "expert") {
    byId("verifyButton").focus({ preventScroll: true });
  }
}

function selectIntent(intent) {
  if (state.account || state.busy) return;
  state.intent = intent === "other_app" ? "other_app" : "target_app";
  byId("intentPanel").classList.remove("needs-attention");
  updateIntentUI();
  replayMotion(document.querySelector(`[data-intent="${state.intent}"]`), "motion-select");
  playSound("select");
  if (state.token) {
    updateVerifyAction();
    byId("verifyButton").focus({ preventScroll: true });
    announce("目标已选择，验证也已完成。现在可以获取账号。" );
  } else {
    announce("目标已选择，可以继续完成访问验证。" );
  }
  startVerification(); // runs PoW or Turnstile based on config
  startTurnstile(); // static gate contract compatibility
  window.setTimeout(() => byId("credential").scrollIntoView({ behavior: "smooth", block: "start" }), 120);
}

function changeIntent() {
  if (state.account || state.busy) return;
  stopTurnstile();
  state.intent = "";
  hideRecovery();
  updateIntentUI();
  byId("headerState").textContent = "等待选择应用";
  byId("intentPanel").scrollIntoView({ behavior: "smooth", block: "center" });
  window.setTimeout(() => document.querySelector("[data-intent]")?.focus({ preventScroll: true }), 180);
  announce("请重新选择要下载的应用。" );
}

function updateTradeoffStoreLink(url) {
  const button = byId("updateTradeoffStoreButton");
  const available = typeof url === "string" && url.length > 0;
  button.disabled = !available;
  button.setAttribute("aria-disabled", String(!available));
}

function setStoreLink(url, exhausted = false) {
  state.purchaseLink = typeof url === "string" ? url : "";
  updateTradeoffStoreLink(state.purchaseLink);
  const link = byId("storeLink");
  const resultBar = byId("resultStoreBar");
  const emptyLink = byId("emptyStoreLink");
  if (!state.purchaseLink) {
    link.removeAttribute("href");
    resultBar.classList.add("hidden");
    emptyLink.removeAttribute("href");
    emptyLink.classList.add("hidden");
    return;
  }
  link.href = state.purchaseLink;
  emptyLink.href = state.purchaseLink;
  emptyLink.classList.toggle("hidden", !exhausted);
  resultBar.classList.add("hidden");
  resultBar.classList.remove("is-attention-entry");
  const strong = link.querySelector("strong");
  const small = link.querySelector("small");
  strong.textContent = "不想继续尝试换号流程？";
  small.textContent = "购买专属小火箭账号，一次解决";
}

function renderResultCopyProgress() {
  const el = byId("copyProgress");
  if (!el) return;
  const icon = document.createElement("img");
  icon.className = "inline-account-icon";
  icon.src = "/assets/assets/appstore-account-guide.png";
  icon.alt = "账户头像";
  el.replaceChildren(
    "进入 App Store 首页右上角点击账户头像 ",
    icon,
    "，对照下方现象，选择对应操作。"
  );
}

function showResultChoices({ returned = false } = {}) {
  showResultActions(returned);
}

function syncUnknownErrorRecovery() {
  const active = Boolean(state.unknownErrorStage);
  const actions = byId("resultActions");
  byId("unknownErrorRecovery").classList.toggle("hidden", !active);
  actions.querySelector(".login-result-evidence").classList.toggle("hidden", active);
  actions.querySelector(".result-choice-grid").classList.toggle("hidden", active);
  byId("unknownErrorBtn").setAttribute("aria-expanded", String(active));
  if (active) {
    byId("resultStoreBar").classList.add("hidden");
    byId("feedbackStep").textContent = "未知错误处理";
    byId("feedbackTitle").textContent = "遇到未知错误，按视频连续重试";
    byId("copyProgress").textContent = "关闭报错后，回到登录页连续重新登录；通常要试几次，某一次可能会成功。看到账号后务必回到这里确认。";
  } else {
    byId("unknownErrorVideo").pause();
  }
}

function showUnknownErrorRecovery() {
  if (!state.account || state.busy || state.feedbackLocked || !state.copied.password) return;
  state.unknownErrorStage = "video";
  syncUnknownErrorRecovery();
  saveSession();
  playSound("open");
  byId("unknownErrorVideo").load();
  byId("feedbackTitle").focus({ preventScroll: true });
  byId("feedbackPanel").scrollIntoView({ behavior: motionQuery.matches ? "auto" : "smooth", block: "start" });
  announce("关闭报错后连续重新登录，通常要试几次；看到账号后务必回到这里确认。仍未成功可自主选择备用方案。" );
}

function showUnknownErrorFallback() {
  if (!state.account || state.busy || state.feedbackLocked) return;
  byId("unknownErrorVideo").pause();
  state.unknownErrorStage = "fallback";
  saveSession();
  showDedicatedAccountSheet();
}

function returnFromUnknownErrorRecovery() {
  state.unknownErrorStage = "";
  byId("unknownErrorVideo").pause();
  showResultChoices();
  byId("unknownErrorBtn").focus({ preventScroll: true });
  saveSession();
  announce("已返回登录状态核对。请按现象选择操作。" );
}

function showUnknownErrorSuccessPath() {
  if (!state.account || state.busy || state.feedbackLocked) return;
  state.unknownErrorStage = "";
  byId("unknownErrorVideo").pause();
  syncUnknownErrorRecovery();
  // One success contract: reuse the existing success action.
  byId("resultActions").querySelector("[data-login-result=\"success\"]").click();
}

// Reuse the established bottom-sheet visuals without altering older sheet controllers.
let dedicatedSheetCleanup = null;
let dedicatedSheetClosing = false;
function openDedicatedSheet(id, focusId) {
  if (dedicatedSheetClosing || byId(id).classList.contains("is-open")) return;
  dedicatedSheetCleanup?.();
  dedicatedSheetClosing = false;
  const sheet = byId(id);
  sheet.classList.remove("hidden", "is-closing");
  sheet.inert = false;
  document.body.classList.add("is-action-sheet-open");
  byId("workspace").inert = true;
  document.querySelector(".skip-link").inert = true;
  void sheet.offsetWidth;
  sheet.classList.add("is-open");
  byId(focusId).focus({ preventScroll: true });
}

function closeDedicatedSheet(id, afterClose) {
  const sheet = byId(id);
  if (!sheet.classList.contains("is-open") || dedicatedSheetClosing) return;
  dedicatedSheetClosing = true;
  sheet.classList.remove("is-open");
  sheet.classList.add("is-closing");
  const panel = sheet.querySelector(".action-sheet-container");
  let timer;
  const finish = () => {
    dedicatedSheetCleanup?.();
    dedicatedSheetClosing = false;
    sheet.classList.add("hidden");
    sheet.classList.remove("is-closing");
    sheet.inert = true;
    document.body.classList.remove("is-action-sheet-open");
    byId("workspace").inert = false;
    document.querySelector(".skip-link").inert = false;
    afterClose?.();
  };
  const onEnd = (event) => {
    if (event.target === panel && event.propertyName === "transform") finish();
  };
  dedicatedSheetCleanup = () => {
    window.clearTimeout(timer);
    panel.removeEventListener("transitionend", onEnd);
    dedicatedSheetCleanup = null;
  };
  if (motionQuery.matches) {
    finish();
  } else {
    panel.addEventListener("transitionend", onEnd);
    const duration = Math.max(0, ...getComputedStyle(panel).transitionDuration.split(",").map((value) => parseFloat(value) * (value.trim().endsWith("ms") ? 1 : 1000)));
    timer = window.setTimeout(finish, duration + 100);
  }
}

function showDedicatedAccountSheet() {
  openDedicatedSheet("dedicatedAccountActionSheet", "dedicatedAccountSheetTitle");
}

function dismissDedicatedAccountSheet() {
  closeDedicatedSheet("dedicatedAccountActionSheet", () => {
    state.unknownErrorStage = "video";
    saveSession();
    byId("unknownErrorGiveUpBtn").focus({ preventScroll: true });
  });
}

function openDedicatedContactSheet() {
  openDedicatedSheet("dedicatedContactActionSheet", "dedicatedContactSheetTitle");
  announce("点击“好的”返回首页，再点右下角客服获取独享账号。" );
}

function showResultActions(returned = false) {
  hideCopyConfirmation();
  state.resultsVisible = true;
  byId("credential").classList.remove("is-result-mode");
  byId("accountView").classList.remove("is-summary");
  byId("attemptCount").classList.remove("hidden");
  byId("resultCredentialHeading").classList.add("hidden");
  const panel = byId("feedbackPanel");
  panel.classList.add("is-ready", "is-results");
  panel.classList.toggle("is-returned", returned);
  byId("feedbackStep").textContent = returned ? "欢迎回来" : "核对结果";
  byId("feedbackTitle").textContent = "核对 App Store 登录状态";
  renderResultCopyProgress();
  byId("accountStep").classList.add("is-complete");
  byId("accountStep").classList.remove("is-current");
  byId("accountStep").querySelector("span").textContent = "✓";
  byId("passwordStep").classList.add("is-complete");
  byId("passwordStep").classList.remove("is-current");
  byId("passwordStep").querySelector("span").textContent = "✓";
  byId("resultStep").classList.add("is-current");
  byId("appStoreInstruction").classList.add("hidden");
  byId("securityGuide").classList.add("hidden");
  byId("showResultsButton").classList.add("hidden");
  byId("targetAppCheck").classList.add("hidden");
  byId("resultActions").classList.remove("hidden");
  const storeBar = byId("resultStoreBar");
  const revealStoreLink = Boolean(state.purchaseLink);
  storeBar.classList.toggle("hidden", !revealStoreLink);
  if (revealStoreLink) replayMotion(storeBar, "is-attention-entry");
  syncUnknownErrorRecovery();
  replayMotion(panel, "motion-panel-enter");
  replayTextMotion(panel);
  replayStepMotion(byId("resultStep"));
  playSound("result");
  document.querySelectorAll("[data-login-result], [data-result], [data-login-unknown-error], .unknown-error-actions button").forEach((button) => {
    button.disabled = state.busy || state.feedbackLocked;
  });
  saveSession();
  if (returned) window.setTimeout(() => byId("feedbackTitle").focus({ preventScroll: true }), 80);
}

function showTargetAppCheck() {
  hideCopyConfirmation();
  state.loginSucceeded = true;
  state.resultsVisible = true;
  byId("feedbackPanel").classList.add("is-ready", "is-results");
  byId("intentPanel").classList.add("hidden");
  byId("credential").classList.remove("is-result-mode");
  byId("accountView").classList.remove("is-summary");
  byId("attemptCount").classList.remove("hidden");
  byId("resultCredentialHeading").classList.add("hidden");
  byId("feedbackStep").textContent = "最后一步";
  byId("feedbackTitle").textContent = "检查下载按钮";
  byId("copyProgress").textContent = "打开应用页面；看到云朵下载图标表示目标已达成。";
  byId("resultActions").classList.add("hidden");
  byId("resultStoreBar").classList.add("hidden");
  byId("resultStoreBar").classList.remove("is-attention-entry");
  byId("appStoreInstruction").classList.add("hidden");
  byId("securityGuide").classList.add("hidden");
  byId("showResultsButton").classList.add("hidden");
  byId("targetAppCheck").classList.remove("hidden");
  byId("resultStep").classList.add("is-current");
  replayMotion(byId("targetAppCheck"), "motion-panel-enter");
  replayTextMotion(byId("feedbackPanel"));
  replayStepMotion(byId("resultStep"));
  playSound("check");
  updateCopyUI();
  saveSession();
  announce("登录成功。现在检查是否可以下载目标应用。" );
}

function updateCopyUI() {
  const isExpert = state.mode === "expert";
  const usernameCopied = Boolean(state.copied.username);
  const usernameEntered = Boolean(state.usernameEntered);
  const passwordCopied = Boolean(state.copied.password);
  const copiedCount = Number(usernameCopied) + Number(passwordCopied);

  document.querySelectorAll("[data-copy]").forEach((button) => {
    const key = button.dataset.copy;
    const copied = Boolean(state.copied[key]);
    button.classList.toggle("is-copied", copied);
    const label = button.querySelector(".copy-label");
    const credentialsComplete = passwordCopied;
    const confirmedStep = !isExpert && copied && !credentialsComplete;
    button.classList.toggle("is-copy-confirmed", confirmedStep);
    const copyLabel = isExpert
      ? (copied ? "可再次复制" : "复制")
      : (credentialsComplete ? "可再次复制" : (copied ? "已复制" : "复制"));
    label.textContent = copyLabel;
    const fieldName = key === "username" ? " Apple ID" : "密码";
    button.setAttribute("aria-label", copyLabel === "已复制" ? `${key === "username" ? "Apple ID" : "密码"}已复制` : `${copyLabel}${fieldName}`);
  });

  const panel = byId("feedbackPanel");
  const title = byId("feedbackTitle");
  const progress = byId("copyProgress");
  const step = byId("feedbackStep");
  panel.classList.toggle("is-ready", isExpert || usernameCopied);
  byId("loginSuccessHint").textContent = isExpert ? "完成并结束" : "仅限已出现左图账号";
  byId("targetAppCheck").classList.toggle("hidden", !state.loginSucceeded);

  byId("accountStep").classList.toggle("is-current", !isExpert && !usernameEntered);
  byId("accountStep").classList.toggle("is-complete", isExpert || usernameEntered);
  byId("accountStep").querySelector("span").textContent = (isExpert || usernameEntered) ? "✓" : "1";
  byId("passwordStep").classList.toggle("is-current", !isExpert && usernameEntered && !passwordCopied);
  byId("passwordStep").classList.toggle("is-complete", isExpert || passwordCopied);
  byId("passwordStep").querySelector("span").textContent = (isExpert || passwordCopied) ? "✓" : "2";
  byId("resultStep").classList.toggle("is-current", isExpert || passwordCopied);

  const usernameButton = document.querySelector('[data-copy="username"]');
  const passwordButton = document.querySelector('[data-copy="password"]');
  usernameButton.classList.toggle("is-primary-copy", !usernameCopied);
  passwordButton.classList.toggle("is-primary-copy", (isExpert && !passwordCopied) || (usernameCopied && !passwordCopied));

  const manualFallback = byId("manualFallback");
  const manualVisible = !isExpert && usernameCopied && !state.resultsVisible;
  manualFallback.classList.toggle("hidden", !manualVisible);
  manualFallback.setAttribute("aria-hidden", String(!manualVisible));

  if (isExpert) {
    byId("appStoreInstruction").classList.add("hidden");
    byId("securityGuide").classList.add("hidden");
    byId("showResultsButton").classList.add("hidden");
    byId("feedbackPanel").classList.toggle("is-ready", passwordCopied);
    byId("resultActions").classList.toggle("hidden", !passwordCopied || state.loginSucceeded);
    if (!passwordCopied) {
      step.textContent = "极速通道";
      title.textContent = "复制账号与密码";
      progress.textContent = "复制完成后去 App Store 登录，登录后再回来确认结果。";
    } else {
      step.textContent = "极速通道";
      title.textContent = "核对 App Store 登录状态";
      renderResultCopyProgress();
    }
    document.querySelectorAll("[data-login-result], [data-result], [data-login-unknown-error], .unknown-error-actions button").forEach((button) => {
      button.disabled = state.busy || state.feedbackLocked || !passwordCopied;
    });
    return;
  }

  byId("appStoreInstruction").classList.toggle("hidden", !usernameCopied || passwordCopied || state.resultsVisible);
  const enteredBtn = byId("accountEnteredButton");
  // 按钮移至 #securityGuide 下方与 #appStoreInstruction 同级，需独立控制显隐条件
  const hideAccountEntered = !usernameCopied || passwordCopied || state.resultsVisible || usernameEntered;
  enteredBtn.classList.toggle("hidden", hideAccountEntered);
  const preflight = byId("accountPreflight");
  const preflightOpen = !isExpert && state.preflightRevealed && !state.preflightAcknowledged && !state.resultsVisible;
  preflight.classList.toggle("hidden", !preflightOpen);
  preflight.setAttribute("aria-hidden", String(!preflightOpen));
  const preflightCheck = byId("accountPreflightCheck");
  if (preflightCheck) preflightCheck.checked = state.preflightAcknowledged;
  const storeLink = byId("appStoreHomeLink");
  const storeAvailable = usernameCopied && !passwordCopied && !state.resultsVisible;
  storeLink.classList.remove("is-gated", "is-attention-ready");
  storeLink.classList.toggle("is-unlocked", storeAvailable);
  storeLink.setAttribute("aria-disabled", String(!storeAvailable));
  const securityGuide = byId("securityGuide");
  const showSecurityGuide = !isExpert && !passwordCopied && !state.resultsVisible && !state.loginSucceeded && usernameCopied && state.securityRevealed;
  securityGuide.classList.toggle("hidden", !showSecurityGuide);
  if (!showSecurityGuide) {
    securityGuide.open = false;
    securityGuide.classList.remove("needs-confirmation", "is-acknowledged");
    byId("securityGuideError").classList.add("hidden");
    resetSecurityHold();
  } else {
    securityGuide.classList.toggle("is-acknowledged", state.securityAcknowledged);
    if (state.securityAcknowledged) {
      securityGuide.classList.remove("needs-confirmation");
      byId("securityGuideError").classList.add("hidden");
      syncSecurityHoldUI();
    } else if (!securityHold.active) {
      resetSecurityHold({ preserveHint: true });
    }
  }
  const securityCheck = byId("securityGuideCheck");
  if (securityCheck) securityCheck.checked = state.securityAcknowledged;
  // 仅当安全引导已展开且尚未蓄力确认（或未通过账号前置确认）时进入锁止等待态，未展开前保持清晰主引导态
  const securityWaitingConfirm = !isExpert && !passwordCopied && ((!state.preflightAcknowledged) || (state.securityRevealed && !state.securityAcknowledged));
  enteredBtn.classList.toggle("is-gated", securityWaitingConfirm);
  const accountEnteredReady = !isExpert && !usernameEntered && !passwordCopied && state.preflightAcknowledged && state.securityAcknowledged;
  enteredBtn.classList.toggle("is-guided-next", accountEnteredReady);
  if (!enteredBtn.classList.contains("is-confirming")) {
    const label = byId("accountEnteredLabel");
    const glyph = enteredBtn.querySelector(".account-copy-glyph");
    const lock = enteredBtn.querySelector(".account-copy-lock");
    const check = enteredBtn.querySelector(".account-copy-check");
    if (label) {
      label.textContent = securityWaitingConfirm ? "先长按上方确认，解锁复制密码" : "已填好账号，复制密码";
    }
    if (glyph) glyph.classList.toggle("hidden", securityWaitingConfirm);
    if (lock) lock.classList.toggle("hidden", !securityWaitingConfirm);
    if (check) check.classList.add("hidden");
  }
  const passwordGateButton = document.querySelector('[data-copy="password"]');
  if (passwordGateButton) passwordGateButton.classList.toggle("is-security-gated", !isExpert && !passwordCopied && (!state.preflightAcknowledged || !state.securityAcknowledged));
  byId("showResultsButton").classList.toggle("hidden", !passwordCopied || state.resultsVisible);
  byId("resultActions").classList.toggle("hidden", !state.resultsVisible || state.loginSucceeded);
  if (state.resultsVisible) {
    document.querySelectorAll("[data-login-result], [data-result], [data-login-unknown-error], .unknown-error-actions button").forEach((button) => {
      button.disabled = state.busy || state.feedbackLocked || !passwordCopied;
    });
    return;
  }
  document.querySelectorAll("[data-login-result], [data-result], [data-login-unknown-error], .unknown-error-actions button").forEach((button) => {
    button.disabled = state.busy || state.feedbackLocked || !passwordCopied;
  });

  if (copiedCount === 0) {
    step.textContent = "当前任务";
    title.textContent = "复制 Apple ID";
    progress.textContent = "复制后，打开 App Store 并进入账户登录页。";
  } else if (!usernameEntered) {
    step.textContent = "第 1 步 · 共 2 步";
    title.textContent = "在 App Store 中登录账号";
    progress.textContent = "账号已复制到剪贴板。";
  } else if (!passwordCopied) {
    step.textContent = "现在";
    title.textContent = "一键复制密码";
    progress.textContent = "账号已输入。点击下方按钮复制密码，再返回 App Store 粘贴。";
  } else if (!state.resultsVisible) {
    step.textContent = "登录后";
    title.textContent = "确认能否登录";
    progress.textContent = "密码已复制。返回 App Store 输入密码，完成后回来继续。";
  }
}

function showAccount(account, options = {}) {
  state.account = account;
  state.leftForAttempt = false;
  state.unknownErrorStage = ["video", "fallback"].includes(options.unknownErrorStage) ? options.unknownErrorStage : "";
  state.resultsVisible = Boolean(options.resultsVisible);
  byId("credential").classList.toggle("is-result-mode", state.resultsVisible);
  byId("accountView").classList.toggle("is-summary", state.resultsVisible);
  byId("attemptCount").classList.toggle("hidden", state.resultsVisible);
  byId("resultCredentialHeading").classList.toggle("hidden", !state.resultsVisible);
  byId("feedbackPanel").classList.remove("is-returned", "is-results", "is-exit-alert");
  byId("username").textContent = account.username;
  byId("password").textContent = account.password;
  byId("region").textContent = account.region || "";
  byId("region").classList.toggle("hidden", !account.region || account.region === "Unknown");
  byId("attemptCount").textContent = `本次第 ${state.attempt} 组`;
  byId("resultAttemptLabel").textContent = `第 ${state.attempt} 组`;
  byId("credentialState").textContent = options.restored ? "已恢复当前账号" : "账号已准备好";
  byId("attemptCount").classList.toggle("hidden", state.resultsVisible);
  state.feedbackLocked = Boolean(options.feedbackLocked);
  byId("feedbackPanel").classList.remove("hidden");
  updateIntentUI();
  byId("archiveEdge").classList.remove("hidden");
  setPhase("ready", "accountView");
  replayMotion(byId("credential"), "motion-credential-ready");
  document.querySelectorAll(".credential-field").forEach((field, index) => {
    field.style.setProperty("--motion-index", String(index));
    replayMotion(field, "motion-field-enter");
  });
  updateCopyUI();
  if (
    options.restored &&
    state.mode !== "expert" &&
    state.securityRevealed &&
    !state.securityAcknowledged &&
    !state.copied.password &&
    !state.resultsVisible
  ) {
    byId("securityGuide").open = true;
  }
  setStoreLink(state.purchaseLink);
  saveSession();
  hideRecovery();
  runScanner();
  announce(options.restored ? "已恢复你刚才使用的账号，可以继续复制和反馈。" : "账号已准备好。请复制账号和密码，只在 App Store 登录。" );
}

function showSuccess() {
  hideCopyConfirmation();
  byId("noviceExitPanel").classList.add("hidden");
  setPhase("success", "successView");
  byId("resultStep").classList.add("is-complete");
  byId("resultStep").classList.remove("is-current");
  byId("resultStep").querySelector("span").textContent = "✓";
  replayStepMotion(byId("resultStep"));
  replayMotion(byId("successView"), "motion-success-enter");
  playSound("success");
  replayTextMotion(byId("successView"));
  byId("intentPanel").classList.add("hidden");
  byId("credentialState").textContent = "反馈已记录";
  byId("feedbackPanel").classList.add("hidden");
  byId("resultStoreBar").classList.add("hidden");
  byId("archiveEdge").classList.add("hidden");
  state.account = null;
  state.copied = { username: false, password: false };
  state.usernameEntered = false;
  state.preflightAcknowledged = false;
  state.preflightRevealed = false;
  state.securityAcknowledged = false;
  state.securityRevealed = false;
  state.pendingNoviceExitResult = "";
  state.signOutGuideOpened = false;
  state.loginSucceeded = false;
  state.resultsVisible = false;
  state.unknownErrorStage = "";
  clearSession();
  hideRecovery();
  runScanner();
  announce("成功达成目标，结果已记录，本次流程已完成。" );
}

function showExhausted(purchaseLink) {
  hideCopyConfirmation();
  byId("intentPanel").classList.add("hidden");
  state.account = null;
  state.copied = { username: false, password: false };
  state.usernameEntered = false;
  state.preflightAcknowledged = false;
  state.preflightRevealed = false;
  state.securityAcknowledged = false;
  state.securityRevealed = false;
  state.pendingNoviceExitResult = "";
  state.signOutGuideOpened = false;
  state.loginSucceeded = false;
  state.resultsVisible = false;
  state.unknownErrorStage = "";
  clearSession();
  byId("feedbackPanel").classList.add("hidden");
  byId("credentialState").textContent = "没有更多共享凭证";
  byId("attemptCount").textContent = `已尝试 ${state.attempt} 组`;
  if (state.intent === "target_app") {
    byId("emptyTitle").textContent = "小火箭专属账号正在同步刷新中";
    const desc = byId("emptyView").querySelector("p:not(.empty-label)");
    if (desc) desc.textContent = "当前轮次小火箭特权账号正在更新同步。可选择底部获取小火箭专属账号，1秒快速解决。";
    const storeBtnSpan = byId("emptyStoreLink")?.querySelector("span");
    if (storeBtnSpan) storeBtnSpan.textContent = "获取小火箭专属账号（1秒解决）";
  } else {
    byId("emptyTitle").textContent = "共享账号已经试完";
    const desc = byId("emptyView").querySelector("p:not(.empty-label)");
    if (desc) desc.textContent = "这一轮没有找到能达成目标的账号。你可以重新开始，或直接购买专属账号。";
    const storeBtnSpan = byId("emptyStoreLink")?.querySelector("span");
    if (storeBtnSpan) storeBtnSpan.textContent = "购买专属账号";
  }
  setPhase("empty", "emptyView");
  replayMotion(byId("emptyView"), "motion-empty-enter");
  replayTextMotion(byId("emptyView"));
  setStoreLink(purchaseLink, true);
  hideRecovery();
  announce(purchaseLink ? "共享账号已试完，可以购买专属账号。" : "共享账号已试完，请稍后再试。" );
}

async function revealOne({ replacement = false } = {}) {
  hideRecovery();
  if (replacement) {
    setPhase("replacing", "accountView");
    byId("credentialState").textContent = "正在归档并更换";
    byId("relayStage").classList.add("is-handoff-out");
    announce("结果已记录，正在自动更换下一组账号。" );
    await new Promise((resolve) => window.setTimeout(resolve, 360));
  } else {
    setPhase("loading", "bootView");
    byId("credentialState").textContent = "正在选择最佳账号";
  }

  try {
    const ticket = await jsonRequest("/api/v2/reveal-ticket", { method: "POST", body: "{}" });
    const payload = await jsonRequest("/api/v2/accounts/reveal", {
      method: "POST",
      body: JSON.stringify({ ticket: ticket.ticket, intent: state.intent }),
    });
    const accounts = Array.isArray(payload.accounts) ? payload.accounts : [];
    state.purchaseLink = payload.purchase_link || state.purchaseLink || "";
    byId("relayStage").classList.remove("is-handoff-out");

    if (payload.exhausted || !accounts.length) {
      showExhausted(state.purchaseLink);
      return;
    }

    if (replacement) {
      byId("noviceExitPanel").classList.add("hidden");
      state.attempt += 1;
      state.copied = { username: false, password: false };
      state.usernameEntered = false;
      state.preflightAcknowledged = false;
      state.preflightRevealed = false;
      state.securityAcknowledged = false;
      state.securityRevealed = false;
      state.pendingNoviceExitResult = "";
      state.signOutGuideOpened = false;
      state.loginSucceeded = false;
      state.resultsVisible = false;
      byId("relayStage").classList.add("is-handoff");
      window.setTimeout(() => byId("relayStage").classList.remove("is-handoff"), 900);
    }
    showAccount(accounts[0]);
  } catch (error) {
    byId("relayStage").classList.remove("is-handoff-out");
    if (state.account) {
      showAccount(state.account, { restored: true, feedbackLocked: state.feedbackLocked, unknownErrorStage: "" });
      showRecovery("换号没有完成", "当前账号还在，网络恢复后可以继续重试换号。", () => revealOne({ replacement: true }));
    } else if (error.status === 403) {
      showVerify("会话已失效，请重新完成验证。" );
    } else {
      setPhase("error", "bootView");
      showRecovery("暂时无法获取账号", error.status === 429 ? "请求有点频繁，请稍等后再重试。" : "安全通道没有连上，请检查网络后重试。", () => revealOne());
    }
    return false;
  }
  return true;
}

async function verifyAndReveal() {
  if (!state.token || !state.intent || state.busy) return;
  setBusy(true);
  setPhase("loading", "bootView");
  byId("credentialState").textContent = "正在验证访问";
  announce("正在验证并获取账号。" );
  try {
    await jsonRequest("/api/v2/session/verify", {
      method: "POST",
      body: JSON.stringify({ token: state.token }),
    });
    await revealOne();
  } catch (error) {
    if (error.status === 403) {
      state.token = "";
      if (window.turnstile && state.widgetId !== null) window.turnstile.reset(state.widgetId);
      showVerify("验证未通过，请重新完成下方验证。" );
    }
  } finally {
    setBusy(false);
  }
}

function showNoviceExitGate(result, options = {}) {
  hideCopyConfirmation();
  const restored = Boolean(options.restored);
  const guideWasOpened = restored && state.signOutGuideOpened;
  state.pendingNoviceExitResult = result;
  state.signOutGuideOpened = guideWasOpened;
  byId("signOutGuideLink").classList.remove("needs-confirmation");
  byId("signOutCheck").checked = false;
  byId("finishAfterSignOutButton").disabled = false;
  byId("replaceAfterSignOutButton").disabled = false;
  byId("finishAfterSignOutButton").classList.remove("is-blocked");
  byId("replaceAfterSignOutButton").classList.remove("is-blocked");
  byId("signOutError").classList.add("hidden");
  const isReplacement = result === "shadowrocket_missing";
  byId("noviceExitPanel").classList.toggle("is-replacement", isReplacement);
  byId("signoutPurposeLabel").textContent = isReplacement ? "尝试下一组前" : "关闭页面前";
  byId("signoutPurposeTitle").textContent = isReplacement ? "先退出当前共享账号" : "还需要完成最后的收尾";
  byId("signoutPurposeCopy").textContent = isReplacement
    ? "退出后再登录下一组账号，避免两个共享账号在 App Store 中混用。"
    : "退出当前共享账号后，你就可以重新登录自己的 App Store 账号。";
  byId("downloadWindowNote").classList.toggle("hidden", isReplacement);
  byId("finishAfterSignOutButton").classList.toggle("hidden", isReplacement);
  byId("replaceAfterSignOutButton").classList.toggle("hidden", !isReplacement);
  byId("targetAppCheck").classList.add("hidden");
  byId("resultActions").classList.add("hidden");
  byId("resultStoreBar").classList.add("hidden");
  byId("resultStoreBar").classList.remove("is-attention-entry");
  byId("showResultsButton").classList.add("hidden");
  byId("noviceExitPanel").classList.remove("hidden");
  byId("feedbackPanel").classList.toggle("is-exit-alert", !isReplacement);
  replayMotion(byId("noviceExitPanel"), "motion-panel-enter");
  replayTextMotion(byId("noviceExitPanel"));
  byId("feedbackStep").textContent = isReplacement ? "换号前" : "重要提醒";
  byId("feedbackTitle").textContent = isReplacement ? "先退出当前 App Store 账号" : "退出前，必须先下载海外应用";
  byId("copyProgress").textContent = isReplacement
    ? "不会换？点击下方自助更换"
    : "当前账号已具备下载权限，一旦退出将无法再次免费获取：";
  byId("feedbackPanel").scrollIntoView({ behavior: "smooth", block: "start" });
  announce(isReplacement ? "请先退出当前 App Store 账号，再尝试下一组。" : "请先下载所需应用，并在完成前退出共享账号。" );
  saveSession();
}

async function submitFeedback(result) {
  if (!state.account || state.busy) return;
  setBusy(true);
  hideRecovery();
  const currentAccountId = state.account.id;
  announce("正在记录使用结果。" );

  try {
    await jsonRequest("/api/v2/accounts/feedback", {
      method: "POST",
      body: JSON.stringify({ account_id: currentAccountId, result }),
    });
    state.feedbackLocked = true;
    resultButtons().forEach((button) => { button.disabled = true; });
    if (result === "shadowrocket_available" || result === "login_success") {
      showSuccess();
    } else {
      const replaced = await revealOne({ replacement: true });
      if (!replaced) return;
    }
  } catch (_) {
    if (state.account && state.account.id === currentAccountId) {
      showAccount(state.account, { restored: true, feedbackLocked: state.feedbackLocked, unknownErrorStage: "" });
      showRecovery(
        state.feedbackLocked ? "结果已记录，但换号未完成" : "反馈没有提交",
        state.feedbackLocked ? "不要重复反馈；点击重试只会继续获取下一组账号。" : "当前账号还在，点击重试即可继续。",
        state.feedbackLocked ? () => revealOne({ replacement: true }) : () => submitFeedback(result),
      );
    }
  } finally {
    setBusy(false);
  }
}

function showVerify(hint = "完成下方验证，账号只会在本次会话中显示。") {
  state.account = null;
  byId("intentPanel").classList.remove("hidden", "is-locked");
  updateIntentUI();
  clearSession();
  byId("verifyHint").textContent = hint;
  updateVerifyAction();
  byId("credentialState").textContent = "等待访问验证";
  byId("attemptCount").textContent = "本次第 1 组";
  byId("feedbackPanel").classList.add("hidden");
  byId("resultStoreBar").classList.add("hidden");
  byId("emptyStoreLink").classList.add("hidden");
  setPhase("verify", "verifyView");
}

async function startVerification() {
  if (state.turnstileLoading || state.turnstileReady || state.token) return;
  if (state.config?.verify_mode === "pow") {
    await startPowVerification();
  } else {
    await startTurnstile();
  }
}

async function startPowVerification() {
  state.turnstileLoading = false;
  state.turnstileReady = true;
  hideRecovery();
  setPhase("verify", "verifyView");
  byId("credentialState").textContent = "等待人工点击验证";
  updateVerifyAction();

  const host = byId("turnstileWidget");
  host.replaceChildren();

  // Render Interactive PoW Checkbox Card
  const box = document.createElement("div");
  box.className = "pow-interactive-card";
  box.style.cssText = "display:flex;align-items:center;justify-content:space-between;padding:14px 18px;background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.12);border-radius:12px;cursor:pointer;user-select:none;transition:all 0.2s;";

  const leftGroup = document.createElement("div");
  leftGroup.style.cssText = "display:flex;align-items:center;gap:12px;";

  const checkCircle = document.createElement("div");
  checkCircle.style.cssText = "width:24px;height:24px;border:2px solid rgba(255,255,255,0.3);border-radius:6px;display:flex;align-items:center;justify-content:center;transition:all 0.2s;background:transparent;";

  const titleText = document.createElement("span");
  titleText.textContent = "点击完成人机验证";
  titleText.style.cssText = "font-size:15px;font-weight:600;color:#f3f4f6;";

  leftGroup.append(checkCircle, titleText);

  const rightTag = document.createElement("span");
  rightTag.textContent = "安全盾";
  rightTag.style.cssText = "font-size:11px;color:#9ca3af;padding:3px 7px;background:rgba(255,255,255,0.06);border-radius:4px;";

  box.append(leftGroup, rightTag);
  host.appendChild(box);

  // Click handler: Only start calculation upon real user click
  let solving = false;
  box.addEventListener("click", async () => {
    if (solving || state.token) return;
    solving = true;
    checkCircle.replaceChildren();
    const spinner = document.createElement("span");
    spinner.style.cssText = "display:inline-block;width:12px;height:12px;border:2px solid #38bdf8;border-top-color:transparent;border-radius:50%;animation:spin 0.8s linear infinite;";
    checkCircle.appendChild(spinner);
    titleText.textContent = "正在校验算力…";

    try {
      const challenge = await jsonRequest("/api/v2/challenge", { method: "GET" });
      if (!challenge?.challenge || !challenge?.salt) throw new Error("challenge_failed");

      let solution = null;
      if (window.Worker) {
        solution = await new Promise((resolve, reject) => {
          const worker = new Worker("/assets/pow-worker.js?v=20260920-2");
          const timer = setTimeout(() => {
            worker.terminate();
            reject(new Error("pow_timeout"));
          }, 15000);

          worker.onmessage = (e) => {
            clearTimeout(timer);
            worker.terminate();
            if (e.data.success || e.data.ok) resolve(e.data.solution ?? e.data.number);
            else reject(new Error("pow_failed"));
          };
          worker.onerror = (err) => {
            clearTimeout(timer);
            worker.terminate();
            reject(err);
          };
          worker.postMessage({
            challenge: challenge.challenge,
            salt: challenge.salt,
            maxnumber: challenge.maxnumber,
          });
        });
      } else {
        const enc = new TextEncoder();
        const max = challenge.maxnumber;
        for (let i = 0; i <= max; i++) {
          const buf = await crypto.subtle.digest("SHA-256", enc.encode(challenge.salt + i));
          const hash = Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
          if (hash === challenge.challenge) {
            solution = i;
            break;
          }
        }
      }

      if (solution === null || solution === undefined) throw new Error("pow_not_solved");

      const payloadObj = {
        algorithm: challenge.algorithm,
        challenge: challenge.challenge,
        number: solution,
        salt: challenge.salt,
        signature: challenge.signature,
      };
      const b64Token = btoa(JSON.stringify(payloadObj));

      await jsonRequest("/api/v2/session/verify", {
        method: "POST",
        body: JSON.stringify({ token: b64Token }),
      });

      // Visual success: Turn green and check
      box.style.background = "rgba(34,197,94,0.08)";
      box.style.borderColor = "rgba(34,197,94,0.35)";
      checkCircle.style.borderColor = "#22c55e";
      checkCircle.style.background = "#22c55e";
      checkCircle.replaceChildren();
      const checkSvg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      checkSvg.setAttribute("viewBox", "0 0 24 24");
      checkSvg.setAttribute("width", "16");
      checkSvg.setAttribute("height", "16");
      checkSvg.setAttribute("stroke", "#000");
      checkSvg.setAttribute("stroke-width", "3");
      checkSvg.setAttribute("fill", "none");
      const checkPath = document.createElementNS("http://www.w3.org/2000/svg", "path");
      checkPath.setAttribute("d", "M20 6L9 17l-5-5");
      checkSvg.appendChild(checkPath);
      checkCircle.appendChild(checkSvg);

      titleText.textContent = "人机验证已通过";
      titleText.style.color = "#4ade80";

      state.token = b64Token;
      state.verified = true;
      byId("credentialState").textContent = "验证已通过";
      updateVerifyAction();
      announce("验证已完成，可以获取账号。");
    } catch (err) {
      solving = false;
      checkCircle.style.borderColor = "#ef4444";
      checkCircle.replaceChildren();
      titleText.textContent = "验证未通过，点击重试";
      titleText.style.color = "#f87171";
      console.error("PoW verification failed:", err);
    }
  });
}

async function startTurnstile() {
  if (state.turnstileLoading || state.turnstileReady || state.token) return;
  state.turnstileLoading = true;
  turnstileRetryCount = 0;
  hideRecovery();
  setPhase("verify", "verifyView");
  byId("credentialState").textContent = "正在加载人机验证";
  resetTurnstileHost();
  try {
    if (!state.config?.turnstile_script_url || !state.config?.turnstile_site_key) throw new Error("configuration_missing");
    await loadScript(state.config.turnstile_script_url);
    if (!window.turnstile) throw new Error("turnstile_unavailable");
    if (state.widgetId !== null) {
      try { window.turnstile.remove(state.widgetId); } catch (_) {}
      state.widgetId = null;
      resetTurnstileHost();
    }
    state.widgetId = window.turnstile.render("#turnstileWidget", {
      sitekey: state.config.turnstile_site_key,
      action: state.config.turnstile_action,
      theme: "dark",
      size: "flexible",
      "refresh-expired": "auto",
      "before-interactive-callback": () => {
        removeTurnstileLoading();
        state.turnstileLoading = false;
        state.turnstileReady = true;
        byId("credentialState").textContent = "等待你完成验证";
        updateVerifyAction();
      },
      callback: (token) => {
        clearTurnstileLoadTimer();
        clearTurnstileFrameObserver();
        removeTurnstileLoading();
        state.turnstileLoading = false;
        state.turnstileReady = true;
        state.token = token;
        turnstileFailureCount = 0;
        updateVerifyAction();
        announce("验证已完成，可以获取账号。" );
      },
      "expired-callback": () => {
        state.token = "";
        updateVerifyAction();
        byId("headerState").textContent = "验证已过期";
        byId("statusLight").classList.remove("is-ready");
        announce("验证已过期，请重新完成验证。" );
      },
      "timeout-callback": () => {
        showTurnstileFailure("人机验证没有完成", "点击重新加载验证；仍未出现时，再刷新页面。" );
      },
      "unsupported-callback": () => {
        showTurnstileFailure("当前浏览器无法完成验证", "请升级 Safari 或改用系统浏览器后重试。" );
      },
      "error-callback": () => {
        showTurnstileFailure("人机验证暂不可用", "点击重新加载验证；仍未出现时，再刷新页面。" );
      },
    });
    watchTurnstileProgress();
  } catch (_) {
    clearTurnstileLoadTimer();
    clearTurnstileFrameObserver();
    removeTurnstileLoading();
    state.turnstileLoading = false;
    state.turnstileReady = false;
    byId("credentialState").textContent = "验证组件未连接";
    showRecovery("人机验证没有加载出来", "点击重新加载验证；仍未出现时，再刷新页面。", () => startTurnstile(), "重新加载验证");
  }
}

function stopTurnstile() {
  clearTurnstileLoadTimer();
  clearTurnstileFrameObserver();
  if (window.turnstile && state.widgetId !== null) {
    try { window.turnstile.remove(state.widgetId); } catch (_) {}
  }
  state.widgetId = null;
  state.token = "";
  state.turnstileLoading = false;
  state.turnstileReady = false;
  const host = byId("turnstileWidget");
  host.replaceChildren();
  const loading = document.createElement("div");
  loading.id = "turnstileLoading";
  loading.className = "turnstile-loading";
  loading.setAttribute("role", "status");
  const spinner = document.createElement("span");
  spinner.setAttribute("aria-hidden", "true");
  const copy = document.createElement("p");
  copy.textContent = "正在加载人机验证…";
  loading.append(spinner, copy);
  host.appendChild(loading);
}

async function initializeApp() {
  try {
    const savedMode = localStorage.getItem("autoshare_mode");
    if (savedMode === "expert" || savedMode === "novice") {
      state.mode = savedMode;
      state.intent = state.mode === "expert" ? "expert" : "";
    }
  } catch (_) {}
  const restored = restoreSession();
  if (restored) return;
  try {
    state.config = await jsonRequest("/api/v2/config", { method: "GET", headers: {} });
    if (!state.config.turnstile_script_url || !state.config.turnstile_site_key) throw new Error("configuration_missing");
    showVerify();
    updateIntentUI();
    // 页面初始化时即刻静默启动验证，提前完成验证
    startVerification();
  } catch (_) {
    setPhase("error", "bootView");
    byId("credentialState").textContent = "服务暂未连接";
    showRecovery("页面没有准备好", "请检查网络后重试。", () => window.location.reload());
  }
}

async function copyText(value) {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(value);
    return;
  }
  const textarea = document.createElement("textarea");
  textarea.value = value;
  textarea.setAttribute("readonly", "");
  textarea.className = "clipboard-proxy";
  document.body.appendChild(textarea);
  textarea.select();
  const copied = document.execCommand("copy");
  textarea.remove();
  if (!copied) throw new Error("copy_failed");
}

function returnHome() {
  clearSession();
  try {
    window.history.replaceState(null, "", "/");
  } catch (_) {
    // A reload below still resets the current document if history is unavailable.
  }
  window.location.reload();
}

function restartFlow() {
  clearSession();
  state.account = null;
  state.attempt = 1;
  state.copied = { username: false, password: false };
  state.usernameEntered = false;
  state.feedbackLocked = false;
  state.loginSucceeded = false;
  state.resultsVisible = false;
  state.preflightAcknowledged = false;
  state.preflightRevealed = false;
  state.securityAcknowledged = false;
  state.securityRevealed = false;
  state.token = "";
  window.location.reload();
}

function playVerifyGooey() {
  playSound("verify");
  const button = byId("verifyButton");
  const host = button.querySelector(".gooey-action-particles");
  if (!host || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  host.replaceChildren();
  button.classList.remove("is-gooey-active");
  const colors = ["#ffffff", "#ffffff", "#e5e7eb", "#f3f4f6"];
  const count = 15;
  for (let i = 0; i < count; i += 1) {
    const angle = ((Math.PI * 2) / count) * i + (Math.random() - .5) * .14;
    const startDistance = 22 + Math.random() * 14;
    const endDistance = 5 + Math.random() * 8;
    const particle = document.createElement("span");
    const point = document.createElement("span");
    particle.className = "gooey-particle";
    point.className = "gooey-point";
    particle.style.setProperty("--start-x", `${Math.cos(angle) * startDistance}px`);
    particle.style.setProperty("--start-y", `${Math.sin(angle) * startDistance}px`);
    particle.style.setProperty("--end-x", `${Math.cos(angle) * endDistance}px`);
    particle.style.setProperty("--end-y", `${Math.sin(angle) * endDistance}px`);
    particle.style.setProperty("--time", `${650 + Math.round(Math.random() * 260)}ms`);
    particle.style.setProperty("--scale", `${.75 + Math.random() * .42}`);
    particle.style.setProperty("--rotate", `${(Math.random() - .5) * 190}deg`);
    point.style.setProperty("--color", colors[Math.floor(Math.random() * colors.length)]);
    particle.appendChild(point);
    host.appendChild(particle);
  }
  void button.offsetWidth;
  button.classList.add("is-gooey-active");
  window.setTimeout(() => {
    button.classList.remove("is-gooey-active");
    host.replaceChildren();
  }, 1100);
}

byId("verifyButton").addEventListener("click", () => {
  if (state.busy) return;
  if (!state.intent) {
    byId("intentPanel").classList.add("needs-attention");
    playSound("error");
    byId("intentPanel").scrollIntoView({ behavior: "smooth", block: "center" });
    announce("请先选择下载目标。" );
    return;
  }
  if (!state.token) {
    byId("turnstileWidget").scrollIntoView({ behavior: "smooth", block: "center" });
    playSound("error");
    announce("请先完成人机验证。" );
    return;
  }
  playVerifyGooey();
  window.setTimeout(() => verifyAndReveal(), 140);
});
byId("restartButton").addEventListener("click", restartFlow);
byId("returnHomeButton").addEventListener("click", () => {
  playSound("open");
  returnHome();
});
document.querySelectorAll(".mode-switch [data-mode]").forEach((btn) => {
  btn.addEventListener("click", () => selectMode(btn.dataset.mode));
});
document.querySelectorAll("[data-intent]").forEach((button) => {
  button.addEventListener("click", () => selectIntent(button.dataset.intent));
});
byId("intentSummary").addEventListener("click", changeIntent);
function openBenefitModal({ fromDedicated = false } = {}) {
  const modal = byId("benefitModal");
  if (!modal) return;
  state.dedicatedCompareReturn = fromDedicated;
  const link = byId("benefitModalShopLink");
  if (link) {
    const url = state.purchaseLink || byId("storeLink")?.getAttribute("href") || "#";
    link.setAttribute("href", url);
    link.classList.toggle("hidden", !fromDedicated && (!url || url === "#"));
    link.querySelector("span").textContent = fromDedicated ? "获取独享账号" : "前往获取小火箭专属账号";
  }
  modal.classList.remove("hidden");
  document.body.classList.add("is-benefit-modal-open");
  byId("benefitModalClose")?.focus({ preventScroll: true });
}

function closeBenefitModal() {
  const modal = byId("benefitModal");
  if (!modal || modal.classList.contains("hidden")) return;
  modal.classList.add("hidden");
  document.body.classList.remove("is-benefit-modal-open");
  if (state.dedicatedCompareReturn) {
    state.dedicatedCompareReturn = false;
    window.setTimeout(showDedicatedAccountSheet, 0);
  }
}

function closeGuideLightbox() {
  const lightbox = byId("guideLightbox");
  if (lightbox.classList.contains("hidden")) return;
  lightbox.classList.add("hidden");
  document.body.classList.remove("is-lightbox-open");
  const trigger = state.lightboxTrigger;
  state.lightboxTrigger = null;
  if (trigger && document.contains(trigger)) trigger.focus({ preventScroll: true });
}

function openGuideLightbox(trigger) {
  const image = byId("guideLightboxImage");
  const caption = byId("guideLightboxCaption");
  image.src = trigger.dataset.guideImage || "";
  image.alt = trigger.querySelector("img")?.alt || "教程示例大图";
  caption.textContent = trigger.dataset.guideCaption || "教程示例";
  state.lightboxTrigger = trigger;
  byId("guideLightbox").classList.remove("hidden");
  document.body.classList.add("is-lightbox-open");
  byId("guideLightboxClose").focus({ preventScroll: true });
}

document.querySelectorAll("[data-guide-image]").forEach((button) => {
  button.addEventListener("click", () => openGuideLightbox(button));
});
byId("guideLightboxClose").addEventListener("click", closeGuideLightbox);
byId("guideLightbox").addEventListener("click", (event) => {
  if (event.target === byId("guideLightbox")) closeGuideLightbox();
});
byId("dedicatedAccountCompareBtn")?.addEventListener("click", () => {
  playSound("open");
  closeDedicatedSheet("dedicatedAccountActionSheet", () => openBenefitModal({ fromDedicated: true }));
});
byId("dedicatedAccountGetBtn")?.addEventListener("click", () => {
  playSound("open");
  closeDedicatedSheet("dedicatedAccountActionSheet", openDedicatedContactSheet);
});
byId("dedicatedAccountActionSheet")?.querySelector(".action-sheet-backdrop")?.addEventListener("click", dismissDedicatedAccountSheet);
byId("dedicatedAccountCloseBtn")?.addEventListener("click", dismissDedicatedAccountSheet);
byId("dedicatedContactConfirmBtn")?.addEventListener("click", () => {
  playSound("check");
  closeDedicatedSheet("dedicatedContactActionSheet", returnHome);
});
const returnToDedicatedAccount = () => closeDedicatedSheet("dedicatedContactActionSheet", showDedicatedAccountSheet);
byId("dedicatedContactActionSheet")?.querySelector(".action-sheet-backdrop")?.addEventListener("click", returnToDedicatedAccount);
byId("dedicatedContactCloseBtn")?.addEventListener("click", returnToDedicatedAccount);
byId("benefitModalShopLink")?.addEventListener("click", (event) => {
  if (!state.dedicatedCompareReturn) return;
  event.preventDefault();
  state.dedicatedCompareReturn = false;
  closeBenefitModal();
  openDedicatedContactSheet();
});

byId("benefitModalClose")?.addEventListener("click", closeBenefitModal);
byId("benefitModal")?.querySelector(".benefit-dialog-backdrop")?.addEventListener("click", closeBenefitModal);
document.querySelectorAll(".store-benefit-pill").forEach((button) => {
  button.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    openBenefitModal();
  });
});
document.addEventListener("keydown", (event) => {
  const dedicatedSheet = [byId("dedicatedAccountActionSheet"), byId("dedicatedContactActionSheet")].find((sheet) => sheet.classList.contains("is-open"));
  const dedicatedCompare = state.dedicatedCompareReturn && !byId("benefitModal").classList.contains("hidden");
  if (event.key === "Tab" && (dedicatedSheet || dedicatedCompare)) {
    const surface = dedicatedSheet || byId("benefitModal");
    const focusable = [...surface.querySelectorAll('button:not(:disabled), a[href], video[controls]')].filter((el) => el.getClientRects().length);
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (!surface.contains(document.activeElement) || document.activeElement.tabIndex < 0) {
      event.preventDefault();
      (event.shiftKey ? last : first)?.focus();
    } else if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  }
  if (event.key === "Escape") {
    if (dedicatedSheet) {
      event.preventDefault();
      if (dedicatedSheet.id === "dedicatedContactActionSheet") returnToDedicatedAccount();
      else dismissDedicatedAccountSheet();
      return;
    }
    if (!byId("benefitModal")?.classList.contains("hidden")) {
      closeBenefitModal();
      return;
    }
    if (!byId("guideLightbox").classList.contains("hidden")) closeGuideLightbox();
  }
});

byId("showResultsButton").addEventListener("click", () => {
  if (state.account && state.copied.password) showResultChoices();
});
function requireAccountPreflightAcknowledgement() {
  if (state.mode === "expert" || state.preflightAcknowledged) return true;
  state.preflightRevealed = true;
  updateCopyUI();
  const preflight = byId("accountPreflight");
  preflight.classList.remove("hidden");
  preflight.classList.add("needs-confirmation");
  byId("accountPreflightError").classList.remove("hidden");
  startPreflightErrorMotion();
  byId("accountPreflightCheck").focus({ preventScroll: true });
  playSound("error");
  byId("accountPreflightCheck").scrollIntoView({ behavior: "smooth", block: "center" });
  announce("请先查看登录提示并勾选确认，然后复制 Apple ID。" );
  return false;
}

const HOLD_DURATION_MS = 3500;
const MAX_SUCTION_PARTICLES = 26;
const securityHold = {
  active: false,
  pointerId: null,
  startX: 0,
  startY: 0,
  startTime: 0,
  progress: 0,
  rafId: 0,
  releaseRafId: 0,
  hintTimer: 0,
  relayTimer: 0,
  lastParticleAt: 0,
  activeSuctionCount: 0,
  suctionSeed: 0,
  keyboardActive: false,
};

function setHoldProgress(value) {
  securityHold.progress = Math.max(0, Math.min(1, value));
  const holdBtn = byId("securityGuideHoldBtn");
  if (holdBtn) holdBtn.style.setProperty("--hold-progress", securityHold.progress.toFixed(4));
}

// 停止并平滑清场正在飞行中的向心吸能微粒（取消或复位时调用）
function clearSuctionEffects({ immediate = false } = {}) {
  const layer = document.getElementById("auraFxLayer");
  securityHold.activeSuctionCount = 0;
  if (!layer) return;
  const activeNodes = layer.querySelectorAll(".aura-suction");
  activeNodes.forEach((node) => {
    if (immediate) {
      node.remove();
      return;
    }
    node.classList.add("is-fading");
    window.setTimeout(() => node.remove(), 180);
  });
}

// 在按钮外围 70~165px 生成一颗向心吸能粒子并按先慢后快引力轨迹吸入能量核
function emitSuctionParticle(holdBtn, progress) {
  if (motionQuery.matches || !holdBtn || securityHold.activeSuctionCount >= MAX_SUCTION_PARTICLES) return;
  const rect = holdBtn.getBoundingClientRect();
  if (!rect || (rect.width === 0 && rect.height === 0)) return;

  const ringEl = holdBtn.querySelector(".security-hold-ring");
  const ringRect = ringEl ? ringEl.getBoundingClientRect() : null;
  const ringCx = ringRect ? ringRect.left + ringRect.width / 2 : rect.left + 32;
  const ringCy = ringRect ? ringRect.top + ringRect.height / 2 : rect.top + rect.height / 2;
  const bladeX = rect.left + rect.width * Math.max(0.18, Math.min(0.95, progress));
  // 70% 微粒吸向左侧旋转法阵能量核，30% 吸向推进中的等离子刀光前沿
  const toCore = securityHold.suctionSeed % 10 < 7;
  const targetX = toCore ? ringCx : bladeX;
  const targetY = ringCy;

  securityHold.suctionSeed += 1;
  const seed = securityHold.suctionSeed;
  const randA = ((seed * 73 + 19) % 100) / 100;
  const randB = ((seed * 41 + 53) % 100) / 100;
  const angle = Math.PI * 2 * ((seed * 0.6180339) % 1);
  const dist = 70 + randA * 95;
  const startX = targetX + Math.cos(angle) * dist;
  const startY = targetY + Math.sin(angle) * dist;
  const dx = targetX - startX;
  const dy = targetY - startY;
  const deg = (Math.atan2(dy, dx) * 180) / Math.PI;

  const spark = document.createElement("span");
  let variant = "aura-suction-amber";
  let durMs = 540 - Math.round(randB * 70);
  if (progress >= 0.8) {
    variant = "aura-suction-critical";
    durMs = 360 - Math.round(randB * 55);
  } else if (progress >= 0.45) {
    variant = "aura-suction-streak";
    durMs = 450 - Math.round(randB * 65);
  }
  spark.className = `aura-suction ${variant}`;
  spark.style.setProperty("--sx", `${startX.toFixed(1)}px`);
  spark.style.setProperty("--sy", `${startY.toFixed(1)}px`);
  spark.style.setProperty("--dx", `${dx.toFixed(1)}px`);
  spark.style.setProperty("--dy", `${dy.toFixed(1)}px`);
  spark.style.setProperty("--rot", `${deg.toFixed(1)}deg`);
  spark.style.setProperty("--dur", `${durMs}ms`);

  const layer = getAuraFxLayer();
  securityHold.activeSuctionCount += 1;
  layer.appendChild(spark);
  window.setTimeout(() => {
    if (spark.isConnected) {
      spark.remove();
      securityHold.activeSuctionCount = Math.max(0, securityHold.activeSuctionCount - 1);
    }
  }, durMs + 40);
}

function syncSecurityHoldUI() {
  const holdBtn = byId("securityGuideHoldBtn");
  const title = byId("securityGuideHoldTitle");
  const hint = byId("securityGuideHoldHint");
  if (!holdBtn) return;
  holdBtn.classList.remove("is-holding", "is-holding-charging", "is-holding-critical", "is-hold-hint");
  if (state.securityAcknowledged) {
    setHoldProgress(1);
    holdBtn.classList.add("is-acknowledged");
    holdBtn.setAttribute("aria-pressed", "true");
    if (title) title.textContent = "✓ 已确认安全提示";
    if (hint) hint.textContent = "点击下方按钮即可直接复制密码";
  } else {
    holdBtn.classList.remove("is-acknowledged");
    holdBtn.setAttribute("aria-pressed", "false");
    if (title) title.textContent = "长按确认：先点“其他选项”，再点“不升级”";
    if (hint && !holdBtn.classList.contains("is-hold-hint")) {
      hint.textContent = "按住 3.5 秒蓄力解锁下方密码";
    }
  }
}

// 清理蓄力定时器、动画帧、停音并清理残余吸能节点，确保换号或重置后状态归零
function resetSecurityHold({ preserveHint = false } = {}) {
  if (securityHold.rafId) window.cancelAnimationFrame(securityHold.rafId);
  if (securityHold.releaseRafId) window.cancelAnimationFrame(securityHold.releaseRafId);
  securityHold.rafId = 0;
  securityHold.releaseRafId = 0;
  securityHold.active = false;
  securityHold.pointerId = null;
  securityHold.keyboardActive = false;
  stopHoldSound();
  clearSuctionEffects({ immediate: true });
  const holdBtn = byId("securityGuideHoldBtn");
  if (!holdBtn) return;
  holdBtn.classList.remove("is-holding", "is-holding-charging", "is-holding-critical");
  if (!preserveHint) {
    window.clearTimeout(securityHold.hintTimer);
    holdBtn.classList.remove("is-hold-hint");
  }
  if (!state.securityAcknowledged) {
    setHoldProgress(0);
  }
  syncSecurityHoldUI();
}

function applySecurityAcknowledged({ burst = false } = {}) {
  state.securityAcknowledged = true;
  state.securityRevealed = true;
  const check = byId("securityGuideCheck");
  if (check) check.checked = true;
  byId("securityGuideError").classList.add("hidden");
  byId("securityGuide").classList.remove("needs-confirmation");
  clearSuctionEffects({ immediate: false });
  if (burst) {
    if (navigator.vibrate) navigator.vibrate([20, 45, 30]);
    playSound("holdUnlock");
  } else {
    playSound("check");
  }
  updateCopyUI();
  saveSession();
  const holdBtn = byId("securityGuideHoldBtn");
  if (burst && holdBtn) {
    triggerHoldReleaseBurst(holdBtn);
  }
  const enteredBtn = byId("accountEnteredButton");
  if (enteredBtn && !enteredBtn.classList.contains("hidden")) {
    replayMotion(enteredBtn, "motion-security-unlocked");
    if (burst && !motionQuery.matches) {
      window.clearTimeout(securityHold.relayTimer);
      enteredBtn.classList.remove("is-energy-charged");
      void enteredBtn.offsetWidth;
      enteredBtn.classList.add("is-energy-charged");
      const relaySweep = document.createElement("span");
      relaySweep.className = "aura-cleave-sweep is-relay-sweep";
      relaySweep.setAttribute("aria-hidden", "true");
      enteredBtn.appendChild(relaySweep);
      securityHold.relayTimer = window.setTimeout(() => {
        relaySweep.remove();
        enteredBtn.classList.remove("is-energy-charged");
      }, 1520);
    }
    if (!motionQuery.matches) {
      window.setTimeout(() => {
        enteredBtn.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }, 70);
    }
  }
  announce("已确认安全操作，现在可点击下方按钮复制密码。");
}

function cancelSecurityHold({ showGentleHint = true } = {}) {
  if (!securityHold.active) return;
  securityHold.active = false;
  securityHold.pointerId = null;
  securityHold.keyboardActive = false;
  if (securityHold.rafId) window.cancelAnimationFrame(securityHold.rafId);
  securityHold.rafId = 0;
  stopHoldSound();
  clearSuctionEffects({ immediate: false });
  const holdBtn = byId("securityGuideHoldBtn");
  if (!holdBtn) return;
  holdBtn.classList.remove("is-holding", "is-holding-charging", "is-holding-critical");
  const startProgress = securityHold.progress;
  const releaseStart = performance.now();
  // 中途松手使用约 450ms 平滑能量回缩动画回退归零
  const releaseDuration = Math.max(160, Math.round(startProgress * 450));
  if (securityHold.releaseRafId) window.cancelAnimationFrame(securityHold.releaseRafId);
  const stepBack = (now) => {
    const ratio = Math.min(1, (now - releaseStart) / releaseDuration);
    const eased = 1 - Math.pow(1 - ratio, 2);
    setHoldProgress(startProgress * (1 - eased));
    if (ratio < 1) {
      securityHold.releaseRafId = window.requestAnimationFrame(stepBack);
    } else {
      securityHold.releaseRafId = 0;
      setHoldProgress(0);
    }
  };
  if (startProgress > 0 && !motionQuery.matches) {
    securityHold.releaseRafId = window.requestAnimationFrame(stepBack);
  } else {
    setHoldProgress(0);
  }
  if (showGentleHint && !state.securityAcknowledged) {
    const hint = byId("securityGuideHoldHint");
    holdBtn.classList.add("is-hold-hint");
    if (hint) hint.textContent = "按住 3.5 秒不放即可完成确认";
    window.clearTimeout(securityHold.hintTimer);
    securityHold.hintTimer = window.setTimeout(() => {
      holdBtn.classList.remove("is-hold-hint");
      if (!securityHold.active && !state.securityAcknowledged && hint) {
        hint.textContent = "按住 3.5 秒蓄力解锁下方密码";
      }
    }, 1800);
  }
}

function startSecurityHold() {
  if (state.securityAcknowledged || securityHold.active) return;
  const holdBtn = byId("securityGuideHoldBtn");
  if (!holdBtn) return;
  if (securityHold.releaseRafId) window.cancelAnimationFrame(securityHold.releaseRafId);
  securityHold.releaseRafId = 0;
  window.clearTimeout(securityHold.hintTimer);
  holdBtn.classList.remove("is-hold-hint", "is-holding-charging", "is-holding-critical");
  byId("securityGuideError").classList.add("hidden");
  const nowStart = performance.now();
  securityHold.active = true;
  securityHold.startTime = nowStart;
  securityHold.lastParticleAt = 0;
  setHoldProgress(0);
  holdBtn.classList.add("is-holding");
  const hint = byId("securityGuideHoldHint");
  if (hint) hint.textContent = "保持按住，蓄力确认中… 3.5s";
  startHoldSound(HOLD_DURATION_MS);
  emitSuctionParticle(holdBtn, 0);

  const tick = (now) => {
    if (!securityHold.active) return;
    const elapsed = now - securityHold.startTime;
    const progress = Math.min(1, elapsed / HOLD_DURATION_MS);
    setHoldProgress(progress);
    const remaining = Math.max(0.1, (HOLD_DURATION_MS - elapsed) / 1000).toFixed(1);

    // 三段进度更新文案与能量阶梯（聚焦能量核柔光场与内部流光）
    if (progress >= 0.8) {
      holdBtn.classList.add("is-holding-charging", "is-holding-critical");
      if (hint) hint.textContent = `即将释放解锁… ${remaining}s`;
    } else if (progress >= 0.45) {
      holdBtn.classList.add("is-holding-charging");
      holdBtn.classList.remove("is-holding-critical");
      if (hint) hint.textContent = `能量汇聚中，继续按住… ${remaining}s`;
    } else if (hint) {
      hint.textContent = `保持按住，蓄力确认中… ${remaining}s`;
    }

    // 节流发射向心吸能微粒流（0~45%:150ms -> 45~80%:95ms -> 80~100%:55ms）
    const particleGap = progress >= 0.8 ? 55 : progress >= 0.45 ? 95 : 150;
    if (now - securityHold.lastParticleAt >= particleGap) {
      securityHold.lastParticleAt = now;
      emitSuctionParticle(holdBtn, progress);
    }

    if (progress >= 1) {
      securityHold.active = false;
      securityHold.pointerId = null;
      securityHold.keyboardActive = false;
      securityHold.rafId = 0;
      stopHoldSound();
      holdBtn.classList.remove("is-holding", "is-holding-charging", "is-holding-critical");
      applySecurityAcknowledged({ burst: true });
      return;
    }
    securityHold.rafId = window.requestAnimationFrame(tick);
  };
  securityHold.rafId = window.requestAnimationFrame(tick);
}

function requireSecurityAcknowledgement() {
  if (state.mode === "expert" || state.copied.password || state.securityAcknowledged) return true;
  const wasRevealed = Boolean(state.securityRevealed);
  state.preflightRevealed = false;
  byId("accountPreflight").classList.remove("needs-confirmation");
  byId("accountPreflightError").classList.add("hidden");
  byId("accountPreflightError").classList.remove("motion-preflight-error");
  byId("accountPreflightCheck").closest(".preflight-confirm")?.classList.remove("needs-attention");
  state.securityRevealed = true;
  updateCopyUI();
  const guide = byId("securityGuide");
  guide.classList.remove("hidden", "is-acknowledged");
  guide.open = true;
  guide.classList.add("needs-confirmation");
  const holdBtn = byId("securityGuideHoldBtn");
  // 首次展开先呈现两步图解与蓄力确认框，避免一上来弹出红字告警；若已展开仍未蓄力却强行点击，再展示引导提示
  byId("securityGuideError").classList.toggle("hidden", !wasRevealed);
  holdBtn?.focus({ preventScroll: true });
  if (wasRevealed) {
    playSound("error");
    holdBtn?.scrollIntoView({ behavior: motionQuery.matches ? "auto" : "smooth", block: "center" });
    announce("请先长按上方确认按钮 3.5 秒，解锁下方复制密码。");
  } else {
    playSound("open");
    guide.scrollIntoView({ behavior: motionQuery.matches ? "auto" : "smooth", block: "start" });
    announce("请先阅读两步安全提示，长按确认按钮 3.5 秒后即可复制密码。");
  }
  return false;
}

const securityHoldBtn = byId("securityGuideHoldBtn");
if (securityHoldBtn) {
  // 拦截长按右键菜单与文字选中，防止 iPhone 长按弹出系统气泡
  securityHoldBtn.addEventListener("contextmenu", (event) => event.preventDefault());
  securityHoldBtn.addEventListener("selectstart", (event) => event.preventDefault());
  securityHoldBtn.addEventListener("dragstart", (event) => event.preventDefault());

  securityHoldBtn.addEventListener("pointerdown", (event) => {
    if (event.button && event.button !== 0) return;
    if (state.securityAcknowledged) return;
    securityHold.pointerId = event.pointerId;
    securityHold.startX = event.clientX;
    securityHold.startY = event.clientY;
    startSecurityHold();
  });
  securityHoldBtn.addEventListener("pointermove", (event) => {
    if (!securityHold.active || event.pointerId !== securityHold.pointerId) return;
    const distance = Math.hypot(event.clientX - securityHold.startX, event.clientY - securityHold.startY);
    if (distance > 18) cancelSecurityHold({ showGentleHint: true });
  });
  const endPointerHold = (event) => {
    if (!securityHold.active) return;
    if (event.pointerId != null && securityHold.pointerId !== null && event.pointerId !== securityHold.pointerId) return;
    cancelSecurityHold({ showGentleHint: true });
  };
  securityHoldBtn.addEventListener("pointerup", endPointerHold);
  securityHoldBtn.addEventListener("pointercancel", endPointerHold);
  securityHoldBtn.addEventListener("pointerleave", (event) => {
    if (event.pointerType === "mouse") endPointerHold(event);
  });
  securityHoldBtn.addEventListener("blur", () => cancelSecurityHold({ showGentleHint: false }));
  // 键盘无障碍与减动效模式兜底支持
  securityHoldBtn.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    if (event.repeat || state.securityAcknowledged) return;
    if (motionQuery.matches) {
      applySecurityAcknowledged({ burst: false });
      return;
    }
    securityHold.keyboardActive = true;
    startSecurityHold();
  });
  securityHoldBtn.addEventListener("keyup", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    if (securityHold.keyboardActive) cancelSecurityHold({ showGentleHint: true });
  });
  securityHoldBtn.addEventListener("click", () => {
    if (motionQuery.matches && !state.securityAcknowledged) {
      applySecurityAcknowledged({ burst: false });
    }
  });
}

// 保留隐藏 checkbox 变更监听作为程序化状态同步与无障碍兜底
byId("securityGuideCheck").addEventListener("change", (event) => {
  const checked = Boolean(event.currentTarget.checked);
  if (checked && !state.securityAcknowledged) {
    applySecurityAcknowledged({ burst: true });
  } else if (!checked) {
    state.securityAcknowledged = false;
    state.securityRevealed = true;
    resetSecurityHold();
    updateCopyUI();
    saveSession();
    announce("第一次复制密码前需要长按确认。");
  }
});

async function copyPasswordAndContinue(button, anchorRect = null) {
  if (!requireAccountPreflightAcknowledgement()) return false;
  if (!requireSecurityAcknowledgement()) return false;
  try {
    await copyText(byId("password").textContent || "");
    state.copied.password = true;
    state.leftForAttempt = true;
    updateCopyUI();
    replayMotion(button, "motion-copy-done");
    replayStepMotion(byId("passwordStep"));
    saveSession();
    const message = "密码复制成功，请返回 App Store 粘贴";
    const enteredBtn = byId("accountEnteredButton");
    const label = byId("accountEnteredLabel");
    const glyph = enteredBtn.querySelector(".account-copy-glyph");
    const lock = enteredBtn.querySelector(".account-copy-lock");
    const check = enteredBtn.querySelector(".account-copy-check");
    label.textContent = "密码已复制，请返回 App Store 粘贴";
    glyph.classList.add("hidden");
    if (lock) lock.classList.add("hidden");
    check.classList.remove("hidden");
    triggerCopyCleaveEffect(button, { particleAnchorRect: anchorRect });
    showCopyConfirmation(message, enteredBtn);
    window.setTimeout(() => {
      label.textContent = "已填好账号，复制密码";
      glyph.classList.remove("hidden");
      if (lock) lock.classList.add("hidden");
      check.classList.add("hidden");
    }, 2600);
    window.setTimeout(() => button.scrollIntoView({ behavior: "smooth", block: "center" }), 80);
  } catch (_) {
    showRecovery("密码没有复制成功", "请点击密码右侧的复制按钮重试，当前账号不会消失。", null);
  }
}

byId("accountEnteredButton").addEventListener("click", () => {
  const button = document.querySelector('[data-copy="password"]');
  if (button && !state.copied.password) {
    if (!requireAccountPreflightAcknowledgement()) return;
    if (!requireSecurityAcknowledgement()) return;
    const anchorRect = byId("accountEnteredButton").getBoundingClientRect();
    state.usernameEntered = true;
    updateCopyUI();
    saveSession();
    copyPasswordAndContinue(button, anchorRect);
  }
});
let preflightSheetCloseTimer = null;
let preflightSheetCloseCleanup = null;
let preflightSheetTrigger = null;
let returnTutorialSheetTrigger = null;
let returnTutorialSheetCloseTimer = null;
let returnTutorialSheetCloseCleanup = null;
let returnTutorialPendingCallback = null;

function cancelPreflightSheetClose() {
  window.clearTimeout(preflightSheetCloseTimer);
  preflightSheetCloseTimer = null;
  preflightSheetCloseCleanup?.();
  preflightSheetCloseCleanup = null;
}

function cancelReturnTutorialSheetClose() {
  window.clearTimeout(returnTutorialSheetCloseTimer);
  returnTutorialSheetCloseTimer = null;
  returnTutorialSheetCloseCleanup?.();
  returnTutorialSheetCloseCleanup = null;
}

function openReturnTutorialActionSheet(triggerElement, onConfirm) {
  const sheet = byId("returnTutorialActionSheet");
  if (!sheet || sheet.classList.contains("is-open")) return;
  cancelReturnTutorialSheetClose();
  returnTutorialSheetTrigger = triggerElement || document.activeElement;
  returnTutorialPendingCallback = onConfirm;
  sheet.classList.remove("hidden", "is-closing");
  sheet.inert = false;
  document.body.classList.add("is-action-sheet-open");
  byId("workspace").inert = true;
  document.querySelector(".skip-link").inert = true;
  void sheet.offsetWidth;
  sheet.classList.add("is-open");
  byId("returnTutorialReviewBtn").focus({ preventScroll: true });
}

function closeReturnTutorialActionSheet({ restoreFocus = true, afterClose = null } = {}) {
  const sheet = byId("returnTutorialActionSheet");
  if (!sheet || !sheet.classList.contains("is-open")) return;
  sheet.classList.remove("is-open");
  sheet.classList.add("is-closing");
  sheet.inert = true;
  byId("workspace").inert = false;
  document.querySelector(".skip-link").inert = false;
  if (restoreFocus) returnTutorialSheetTrigger?.focus({ preventScroll: true });
  const panel = sheet.querySelector(".action-sheet-container");
  const finish = () => {
    if (!sheet.classList.contains("is-closing")) return;
    cancelReturnTutorialSheetClose();
    sheet.classList.add("hidden");
    sheet.classList.remove("is-closing");
    document.body.classList.remove("is-action-sheet-open");
    if (afterClose) afterClose();
  };
  const duration = Math.max(0, ...getComputedStyle(panel).transitionDuration.split(",").map((value) => {
    const time = value.trim();
    return parseFloat(time) * (time.endsWith("ms") ? 1 : 1000);
  }));
  if (motionQuery.matches || duration === 0) {
    finish();
    return;
  }
  const onExitEnd = (event) => {
    if (event.target === panel && event.propertyName === "transform") finish();
  };
  panel.addEventListener("transitionend", onExitEnd);
  returnTutorialSheetCloseCleanup = () => panel.removeEventListener("transitionend", onExitEnd);
  returnTutorialSheetCloseTimer = window.setTimeout(finish, duration + 100);
}

byId("returnTutorialActionSheet")?.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    event.preventDefault();
    closeReturnTutorialActionSheet();
  } else if (event.key === "Tab") {
    event.preventDefault();
    const next = document.activeElement === byId("returnTutorialReviewBtn")
      ? byId("returnTutorialConfirmBtn") : byId("returnTutorialReviewBtn");
    next.focus({ preventScroll: true });
  }
});

byId("returnTutorialReviewBtn")?.addEventListener("click", () => {
  playSound("press");
  closeReturnTutorialActionSheet();
});

byId("returnTutorialConfirmBtn")?.addEventListener("click", () => {
  playSound("check");
  const cb = returnTutorialPendingCallback;
  returnTutorialPendingCallback = null;
  closeReturnTutorialActionSheet({
    restoreFocus: false,
    afterClose: () => {
      cb?.();
    }
  });
});

byId("returnTutorialActionSheet")?.querySelector(".action-sheet-backdrop")?.addEventListener("click", () => {
  closeReturnTutorialActionSheet();
});

function openPreflightActionSheet() {
  const sheet = byId("preflightActionSheet");
  if (!sheet || sheet.classList.contains("is-open")) return;
  cancelPreflightSheetClose();
  preflightSheetTrigger = byId("accountPreflightCheck");
  sheet.classList.remove("hidden", "is-closing");
  sheet.inert = false;
  document.body.classList.add("is-action-sheet-open");
  byId("workspace").inert = true;
  document.querySelector(".skip-link").inert = true;
  void sheet.offsetWidth;
  sheet.classList.add("is-open");
  byId("preflightReviewBtn").focus({ preventScroll: true });
}

function closePreflightActionSheet({ restoreFocus = true, afterClose = null } = {}) {
  const sheet = byId("preflightActionSheet");
  if (!sheet || !sheet.classList.contains("is-open")) return;
  sheet.classList.remove("is-open");
  sheet.classList.add("is-closing");
  sheet.inert = true;
  // Release interaction immediately: clipboard writes retain their click gesture.
  byId("workspace").inert = false;
  document.querySelector(".skip-link").inert = false;
  if (restoreFocus) preflightSheetTrigger?.focus({ preventScroll: true });
  const panel = sheet.querySelector(".action-sheet-container");
  const finish = () => {
    if (!sheet.classList.contains("is-closing")) return;
    cancelPreflightSheetClose();
    sheet.classList.add("hidden");
    sheet.classList.remove("is-closing");
    document.body.classList.remove("is-action-sheet-open");
    if (afterClose) afterClose();
  };
  const duration = Math.max(0, ...getComputedStyle(panel).transitionDuration.split(",").map((value) => {
    const time = value.trim();
    return parseFloat(time) * (time.endsWith("ms") ? 1 : 1000);
  }));
  if (motionQuery.matches || duration === 0) {
    finish();
    return;
  }
  // Only the surface exit owns unmounting; inner text fades must not cut it off.
  const onExitEnd = (event) => {
    if (event.target === panel && event.propertyName === "transform") finish();
  };
  panel.addEventListener("transitionend", onExitEnd);
  preflightSheetCloseCleanup = () => panel.removeEventListener("transitionend", onExitEnd);
  // Background tabs or changed motion preferences can suppress transitionend.
  preflightSheetCloseTimer = window.setTimeout(finish, duration + 100);
}

byId("preflightActionSheet").addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    event.preventDefault();
    closePreflightActionSheet();
  } else if (event.key === "Tab") {
    event.preventDefault();
    const next = document.activeElement === byId("preflightReviewBtn")
      ? byId("preflightConfirmReadBtn") : byId("preflightReviewBtn");
    next.focus({ preventScroll: true });
  }
});

async function acknowledgePreflightAndCopy() {
  closePreflightActionSheet({ restoreFocus: false });
  state.preflightAcknowledged = true;
  state.preflightRevealed = true;
  const check = byId("accountPreflightCheck");
  if (check) check.checked = true;
  playSound("check");
  byId("accountPreflightError").classList.add("hidden");
  byId("accountPreflightError").classList.remove("motion-preflight-error");
  byId("accountPreflightCheck").closest(".preflight-confirm")?.classList.remove("needs-attention");
  byId("accountPreflight").classList.remove("needs-confirmation");
  updateCopyUI();
  if (!state.copied.username && state.account) {
    try {
      await copyText(byId("username").textContent || "");
    } catch (_) {
      updateCopyUI();
      saveSession();
      showRecovery("没有复制成功", "请再点一次账号旁的“复制”按钮。", null);
      document.querySelector('[data-copy="username"]')?.focus({ preventScroll: true });
      announce("已确认阅读，但账号没有复制成功。请再点一次复制按钮。");
      return;
    }
    state.copied.username = true;
    state.leftForAttempt = true;
    playSound("copy");
    updateCopyUI();
    const userBtn = document.querySelector('[data-copy="username"]');
    if (userBtn) {
      replayMotion(userBtn, "motion-copy-done");
      triggerCopyCleaveEffect(userBtn);
    }
    replayStepMotion(byId("accountStep"));
    showCopyConfirmation("Apple ID复制成功", userBtn || byId("accountPreflightCheck"));
    window.setTimeout(() => {
      byId("appStoreHomeLink").focus({ preventScroll: true });
      byId("appStoreHomeLink").scrollIntoView({ behavior: "smooth", block: "center" });
    }, 150);
  }
  saveSession();
  announce("已确认 App Store 登录两种情况，Apple ID 已复制。");
}

byId("accountPreflightCheck").addEventListener("click", (event) => {
  if (!state.preflightAcknowledged) {
    event.preventDefault(); // 拦截盲勾，呼出 Action Sheet
    openPreflightActionSheet();
  }
});

byId("preflightConfirmReadBtn").addEventListener("click", acknowledgePreflightAndCopy);

byId("preflightReviewBtn").addEventListener("click", () => {
  closePreflightActionSheet({ restoreFocus: false, afterClose: () => {
    const example = byId("accountPreflightExample");
    example.focus({ preventScroll: true });
    example.scrollIntoView({ behavior: motionQuery.matches ? "auto" : "smooth", block: "start" });
    replayMotion(example);
  } });
});

byId("preflightActionSheet")?.querySelector(".action-sheet-backdrop")?.addEventListener("click", closePreflightActionSheet);

byId("appStoreHomeLink").addEventListener("click", (event) => {
  if (!state.account || !state.copied.username || state.copied.password) {
    event.preventDefault();
    return;
  }
  state.leftForAttempt = true;
  saveSession();
  announce("正在打开 App Store Today 首页。若未正常打开，请按下方手动步骤操作。" );
});
byId("needAccountButton").addEventListener("click", () => {
  playSound("open");
  if (!state.purchaseLink) {
    announce("专属账号入口暂不可用。" );
    return;
  }
  window.open(state.purchaseLink, "_blank", "noopener,noreferrer");
  announce("正在打开专属账号店铺。" );
});
byId("updateTradeoffStoreButton").addEventListener("click", () => {
  playSound("open");
  if (!state.purchaseLink) {
    announce("专属账号入口暂不可用。" );
    return;
  }
  window.open(state.purchaseLink, "_blank", "noopener,noreferrer");
  announce("正在打开专属账号店铺。" );
});

byId("signOutGuideLink").addEventListener("click", () => {
  playSound("open");
  state.signOutGuideOpened = true;
  byId("signOutError").classList.add("hidden");
  announce("退出教程已打开。完成后返回并勾选确认。" );
});

byId("signOutCheck").addEventListener("change", (event) => {
  const checked = Boolean(event.currentTarget.checked);
  if (checked) {
    playSound("check");
    byId("signOutError").classList.add("hidden");
    byId("signOutCheck").closest(".signout-confirm")?.classList.remove("needs-attention");
    byId("finishAfterSignOutButton").classList.remove("is-blocked");
    byId("replaceAfterSignOutButton").classList.remove("is-blocked");
    byId("finishAfterSignOutButton").textContent = "已退出，完成本次使用";
    byId("replaceAfterSignOutButton").textContent = "已退出，尝试下一个账号";
  }
});

async function completeNoviceExit(expectedReplacement) {
  const result = state.pendingNoviceExitResult || (expectedReplacement ? "shadowrocket_missing" : "shadowrocket_available");
  const isReplacement = result === "shadowrocket_missing";
  if (isReplacement !== expectedReplacement) return;
  const isChecked = byId("signOutCheck").checked;
  const btn = expectedReplacement ? byId("replaceAfterSignOutButton") : byId("finishAfterSignOutButton");

  if (!state.signOutGuideOpened || !isChecked) {
    byId("signOutError").classList.remove("hidden");
    const confirmBox = byId("signOutCheck").closest(".signout-confirm");
    if (confirmBox) {
      confirmBox.classList.remove("needs-attention");
      void confirmBox.offsetWidth;
      confirmBox.classList.add("needs-attention");
    }
    byId("signOutGuideLink").classList.add("needs-confirmation");
    btn.classList.add("is-blocked");
    btn.textContent = !state.signOutGuideOpened ? "请先查看上方第 1 步退出教程 ↑" : "请先勾选上方第 2 步确认框 ↑";

    playSound("error");
    confirmBox?.scrollIntoView({ behavior: "smooth", block: "center" });
    announce("请先查看退出教程并确认已退出。");
    return;
  }

  byId("signOutGuideLink").classList.remove("needs-confirmation");
  btn.classList.remove("is-blocked");

  // 关键业务动线分流：
  // 1. 如果是「没有小火箭 / 尝试下一个账号」(isReplacement = true)，用户当前就在本站继续换号操作，不需要返回上游教程，直接提交换号！
  // 2. 只有当用户「已成功下载完成 / 完成本次使用」(isReplacement = false)，才需要弹窗提醒用户别忘了回到上游原教程。
  if (isReplacement) {
    await submitFeedback(result);
    state.pendingNoviceExitResult = "";
    state.signOutGuideOpened = false;
    return;
  }

  openReturnTutorialActionSheet(btn, async () => {
    await submitFeedback(result);
    state.pendingNoviceExitResult = "";
    state.signOutGuideOpened = false;
  });
}

byId("finishAfterSignOutButton").addEventListener("click", () => { playSound("press"); completeNoviceExit(false); });
byId("replaceAfterSignOutButton").addEventListener("click", () => { playSound("press"); completeNoviceExit(true); });

byId("targetAppLink").addEventListener("click", () => {
  playSound("open");
  state.leftForAttempt = true;
  saveSession();
  announce("正在打开应用页面。检查是否出现云朵下载图标。" );
});
byId("retryButton").addEventListener("click", () => {
  playSound("press");
  if (state.pendingAction && !state.busy) state.pendingAction();
});
byId("differentPageButton").addEventListener("click", () => {
  const button = byId("differentPageButton");
  const panel = byId("differentPageHelp");
  const expanded = button.getAttribute("aria-expanded") === "true";
  button.setAttribute("aria-expanded", String(!expanded));
  panel.classList.toggle("hidden", expanded);
  if (!expanded) {
    playSound("open");
    replayMotion(panel, "motion-disclosure-enter");
  }
});

document.querySelectorAll("[data-login-result]").forEach((button) => {
  button.addEventListener("click", async () => {
    if (button.dataset.loginResult !== "success" || state.busy || state.feedbackLocked) return;
    if (state.mode === "expert") {
      playSound("result");
      await submitFeedback("login_success");
      return;
    }
    if (state.intent === "target_app") {
      playSound("result");
      showTargetAppCheck();
    } else {
      playSound("open");
      showNoviceExitGate("login_success");
    }
  });
});

document.querySelectorAll("[data-result]").forEach((button) => {
  button.addEventListener("click", () => {
    if (state.busy || state.feedbackLocked) return;
    playSound("result");
    const result = button.dataset.result;
    if (state.mode === "novice" && (result === "shadowrocket_available" || result === "shadowrocket_missing")) {
      showNoviceExitGate(result);
      return;
    }
    submitFeedback(result);
  });
});

byId("unknownErrorBtn")?.addEventListener("click", showUnknownErrorRecovery);
byId("unknownErrorSuccessBtn")?.addEventListener("click", showUnknownErrorSuccessPath);
byId("unknownErrorGiveUpBtn")?.addEventListener("click", showUnknownErrorFallback);
byId("unknownErrorBackBtn")?.addEventListener("click", returnFromUnknownErrorRecovery);

document.querySelectorAll("[data-copy]").forEach((button) => {
  button.addEventListener("click", async () => {
    if (!state.account || state.busy || button.getAttribute("aria-disabled") === "true") return;
    const key = button.dataset.copy;
    const target = byId(key);
    try {
      if (key === "password" && !state.copied.username && state.intent !== "expert") {
        showRecovery("请先复制 Apple ID", "先复制 Apple ID 并在 App Store 输入，再回来复制密码。", null);
        announce("请先复制 Apple ID，再复制密码。当前账号不会消失。" );
        return;
      }
      if (key === "username" && !requireAccountPreflightAcknowledgement()) return;
      if (key === "password" && !requireSecurityAcknowledgement()) return;
      await copyText(target.textContent || "");
      const wasCopied = Boolean(state.copied[key]);
      state.copied[key] = true;
      playSound("copy");
      if (key === "username" && state.mode === "novice") {
        state.preflightRevealed = false;
        state.securityRevealed = false;
      }
      state.leftForAttempt = key === "username";
      hideRecovery();
      if (state.resultsVisible) {
        const fieldName = key === "username" ? "Apple ID" : "密码";
        saveSession();
        triggerCopyCleaveEffect(button);
        showCopyConfirmation(`${fieldName}再次复制成功`, button);
        return;
      }
      updateCopyUI();
      replayMotion(button, "motion-copy-done");
      triggerCopyCleaveEffect(button);
      if (!wasCopied) replayStepMotion(key === "username" ? byId("accountStep") : byId("passwordStep"));
      saveSession();
      const fieldName = key === "username" ? "Apple ID" : "密码";
      const confirmation = wasCopied ? `${fieldName}再次复制成功` : `${fieldName}复制成功`;
      showCopyConfirmation(confirmation, button);
      if (!wasCopied && key === "username" && state.mode === "novice") {
        announce("Apple ID 已复制。现在打开 App Store，进入账户页并粘贴。" );
        window.setTimeout(() => byId("feedbackPanel").scrollIntoView({ behavior: "smooth", block: "start" }), 120);
      }
      if (!wasCopied && key === "password") announce("密码复制成功。返回 App Store 输入密码，登录后回来确认结果。" );
    } catch (_) {
      showRecovery("没有复制成功", "长按文字可手动选择复制，当前账号不会消失。", null);
    }
  });
});

window.addEventListener("pageshow", (event) => {
  if (event.persisted && state.account) announce("已返回，当前账号仍保留在页面中。" );
});

document.addEventListener("visibilitychange", () => {
  if (state.account && document.hidden) state.leftForAttempt = true;
  if (!document.hidden && state.account) {
    announce(state.copied.password ? "欢迎回来。现在确认能否登录。" : "欢迎回来。请继续完成当前步骤。" );
    if (state.leftForAttempt && state.copied.username && !state.copied.password) {
      announce("欢迎回来。点击“已输入账号，一键复制密码”即可继续。" );
      window.setTimeout(() => byId("accountEnteredButton").scrollIntoView({ behavior: "smooth", block: "center" }), 80);
    }
    if (state.leftForAttempt && state.copied.password && !state.resultsVisible) {
      showResultChoices({ returned: true });
      saveSession();
      window.setTimeout(() => byId("feedbackPanel").scrollIntoView({ behavior: "smooth", block: "nearest" }), 80);
    }
  }
});

setupDetailsMotion();
initializeApp();
