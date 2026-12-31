(function (global) {
  "use strict";

  // 解析默认图解版式：支持 URL 查询参数 ?layout=portrait / ?layout=landscape
  function resolveDefaultLayout(searchString, defaultLayout) {
    var query = String(searchString || "");
    if (/(?:^\?|&)layout=portrait(?:&|$)/.test(query)) return "portrait";
    if (/(?:^\?|&)layout=landscape(?:&|$)/.test(query)) return "landscape";
    return defaultLayout === "portrait" ? "portrait" : "landscape";
  }

  // 提炼顶部速跳导航短标题，确保 390px 手机端 4 步一屏完整可见
  var NAV_SHORT_LABELS = {
    ch1: "宇宙签",
    ch2: "软件源",
    ch3: "防回弹",
    ch4: "小火箭",
  };

  // 为代码块提供语境化中文标签，替代冷冰冰的 Plain Text
  var CODE_LABELS = {
    "appstore-url": "软件源地址 · 用于 STEP 04 粘贴",
    "shadowrocket-rules": "Shadowrocket [Rule] 3 行防回弹规则",
  };

  function initDocumentPage() {
    if (typeof window === "undefined" || typeof document === "undefined") return;
    var DATA = window.IRELOC_GUIDE_DATA;
    if (!DATA) return;

    var SVG_NS = "http://www.w3.org/2000/svg";
    var state = {
      layout: resolveDefaultLayout(window.location.search, DATA.defaultLayout),
      lightboxOpen: false,
      zoomScale: 1,
      fitWidth: 0,
      imgNaturalWidth: 0,
      imgNaturalHeight: 0,
      activeChapterId: DATA.chapters && DATA.chapters[0] ? DATA.chapters[0].id : "",
      lastTriggerEl: null,
    };

    var dom = {
      body: document.body,
      docTitle: document.getElementById("docTitle"),
      chapterNav: document.getElementById("chapterNav"),
      layoutSwitcher: document.getElementById("layoutSwitcher"),
      layoutLandscapeBtn: document.getElementById("layoutLandscapeBtn"),
      layoutPortraitBtn: document.getElementById("layoutPortraitBtn"),
      guideTipHost: document.getElementById("guideTipHost"),
      chaptersHost: document.getElementById("chaptersHost"),
      lightbox: document.getElementById("imageLightbox"),
      lightboxCaption: document.getElementById("lightboxCaption"),
      lightboxStage: document.getElementById("lightboxStage"),
      lightboxImg: document.getElementById("lightboxImg"),
      lightboxZoomOutBtn: document.getElementById("lightboxZoomOutBtn"),
      lightboxZoomBtn: document.getElementById("lightboxZoomBtn"),
      lightboxZoomInBtn: document.getElementById("lightboxZoomInBtn"),
      lightboxCloseBtn: document.getElementById("lightboxCloseBtn"),
      lightboxHint: document.getElementById("lightboxHint"),
      statusToast: document.getElementById("statusToast"),
    };

    var chapterPosterRefs = [];
    var navLinkMap = {};
    var toastTimer = null;
    // 桌面端鼠标左键抓手拖拽状态（与触屏原生惯性滑动彻底解耦）
    var panState = {
      active: false,
      pointerId: null,
      startX: 0,
      startY: 0,
      scrollLeft: 0,
      scrollTop: 0,
      dragged: false,
      suppressClickUntil: 0,
    };
    // 移动端双指实时捏合无级缩放状态（仅在双指同时触控时生效，单指零干扰）
    var pinchState = {
      active: false,
      startDist: 0,
      startScale: 1,
      anchorRatioX: 0.5,
      anchorRatioY: 0.5,
    };

    function el(tag, className, text) {
      var node = document.createElement(tag);
      if (className) node.className = className;
      if (text !== undefined && text !== null) node.textContent = String(text);
      return node;
    }

    // 使用安全原生 SVG DOM 构造统一风格图标（零字符串拼接）
    function buildSvg(paths, className) {
      var svg = document.createElementNS(SVG_NS, "svg");
      svg.setAttribute("viewBox", "0 0 24 24");
      svg.setAttribute("aria-hidden", "true");
      if (className) svg.setAttribute("class", className);
      for (var i = 0; i < paths.length; i += 1) {
        var spec = paths[i];
        var shape = document.createElementNS(SVG_NS, spec.tag);
        for (var attr in spec.attrs) {
          if (Object.prototype.hasOwnProperty.call(spec.attrs, attr)) {
            shape.setAttribute(attr, spec.attrs[attr]);
          }
        }
        svg.appendChild(shape);
      }
      return svg;
    }

    function buildCopyIcon() {
      return buildSvg(
        [
          { tag: "rect", attrs: { x: "8", y: "8", width: "11", height: "11", rx: "2" } },
          { tag: "path", attrs: { d: "M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" } },
        ],
        "copy-icon-copy"
      );
    }

    function buildCheckIcon() {
      return buildSvg(
        [{ tag: "path", attrs: { d: "M5 13l4.5 4.5L19 7.5" } }],
        "copy-icon-check"
      );
    }

    function buildZoomIcon() {
      return buildSvg([
        { tag: "circle", attrs: { cx: "11", cy: "11", r: "7" } },
        { tag: "path", attrs: { d: "M20 20l-3.8-3.8M11 8v6M8 11h6" } },
      ]);
    }

    function buildBookIcon() {
      return buildSvg([
        { tag: "path", attrs: { d: "M4 5.5A2.5 2.5 0 0 1 6.5 3H12v17H6.5A2.5 2.5 0 0 0 4 22z" } },
        { tag: "path", attrs: { d: "M20 5.5A2.5 2.5 0 0 0 17.5 3H12v17h5.5a2.5 2.5 0 0 1 2.5 2z" } },
      ]);
    }

    function buildFlowArrowIcon() {
      return buildSvg([
        { tag: "path", attrs: { d: "M5 12h14M13 6l6 6-6 6" } },
      ]);
    }

    function buildNoteIcon(chapterId, tone) {
      if (chapterId === "ch2") {
        // 链接 / 软件源图标
        return buildSvg([
          { tag: "path", attrs: { d: "M10 13a5 5 0 0 0 7.07 0l2.12-2.12a5 5 0 0 0-7.07-7.07L10.9 5" } },
          { tag: "path", attrs: { d: "M14 11a5 5 0 0 0-7.07 0l-2.12 2.12a5 5 0 1 0 7.07 7.07L13.1 19" } },
        ]);
      }
      if (chapterId === "ch4") {
        // 规则代码 / 过滤盾牌图标
        return buildSvg([
          { tag: "path", attrs: { d: "M12 3l7 3v6c0 4.5-3 7.8-7 9-4-1.2-7-4.5-7-9V6z" } },
          { tag: "path", attrs: { d: "M9.5 12.2l1.8 1.8 3.6-3.8" } },
        ]);
      }
      if (tone === "blue") {
        // 信息提示图标
        return buildSvg([
          { tag: "circle", attrs: { cx: "12", cy: "12", r: "9" } },
          { tag: "path", attrs: { d: "M12 11v5M12 8h.01" } },
        ]);
      }
      return buildSvg([
        { tag: "path", attrs: { d: "M12 4l8 14H4z" } },
        { tag: "path", attrs: { d: "M12 10v4M12 17h.01" } },
      ]);
    }

    // 使用完整代理对安全清洗开头 Emoji 圆点，避免 UTF-16 半码元残留乱码
    function stripLeadingSwatchEmoji(text) {
      return String(text || "").replace(/^(?:\uD83D\uDD35|\uD83D\uDFE1|\uD83D\uDFE2)\s*/, "");
    }

    function appendSegments(parent, segments, stripEmoji, highlightFlowKeys) {
      for (var i = 0; i < segments.length; i += 1) {
        var seg = segments[i];
        var raw = i === 0 && stripEmoji ? stripLeadingSwatchEmoji(seg.text) : seg.text;
        if (!raw) continue;
        if (seg.highlight === "red") {
          parent.appendChild(el("mark", "callout-red-mark", raw));
        } else if (
          highlightFlowKeys &&
          seg.bold &&
          (raw.indexOf("→") !== -1 || raw.indexOf("①") !== -1 || raw.indexOf("第 1 步") !== -1)
        ) {
          parent.appendChild(el("span", "legend-flow-key", raw));
        } else if (seg.bold) {
          parent.appendChild(el("strong", "", raw));
        } else {
          parent.appendChild(document.createTextNode(raw));
        }
      }
    }

    function showStatusToast(message) {
      if (!dom.statusToast) return;
      dom.statusToast.textContent = String(message || "");
      dom.statusToast.classList.add("is-visible");
      window.clearTimeout(toastTimer);
      toastTimer = window.setTimeout(function () {
        dom.statusToast.classList.remove("is-visible");
      }, 2200);
    }

    function execCommandCopy(value) {
      var area = document.createElement("textarea");
      area.className = "clipboard-proxy";
      area.value = value;
      area.setAttribute("readonly", "");
      document.body.appendChild(area);
      area.focus();
      area.select();
      area.setSelectionRange(0, value.length);
      var ok = false;
      try {
        ok = document.execCommand("copy");
      } catch (_) {
        ok = false;
      }
      document.body.removeChild(area);
      if (!ok) throw new Error("copy_failed");
      return true;
    }

    function copyText(value) {
      var text = String(value || "");
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function" && window.isSecureContext) {
        return navigator.clipboard.writeText(text).catch(function () {
          return execCommandCopy(text);
        });
      }
      return Promise.resolve(execCommandCopy(text));
    }

    // 同步版式参数到 URL（不污染浏览器历史记录，刷新或分享直达当前版式）
    function syncLayoutToUrl(mode) {
      try {
        if (!window.history || typeof window.history.replaceState !== "function") return;
        var url = new URL(window.location.href);
        if (mode === "portrait") {
          url.searchParams.set("layout", "portrait");
        } else {
          url.searchParams.delete("layout");
        }
        window.history.replaceState(null, "", url.pathname + url.search + url.hash);
      } catch (_) {
        // 忽略不支持 history API 的受限环境
      }
    }

    // 渲染顶部章节导航栏
    function renderChapterNav() {
      if (!dom.chapterNav || !DATA.chapters) return;
      DATA.chapters.forEach(function (chapter) {
        var link = el("a", "chapter-nav-link");
        link.href = "#chapter-" + chapter.id;
        link.dataset.chapterId = chapter.id;
        var num = el("span", "chapter-nav-num", "0" + chapter.index);
        var label = el("span", "", NAV_SHORT_LABELS[chapter.id] || ("第 " + chapter.index + " 步"));
        link.appendChild(num);
        link.appendChild(label);
        link.addEventListener("click", function () {
          setCurrentChapterNav(chapter.id);
        });
        dom.chapterNav.appendChild(link);
        navLinkMap[chapter.id] = link;
      });
      setCurrentChapterNav(state.activeChapterId);
    }

    function setCurrentChapterNav(chapterId) {
      if (!chapterId) return;
      state.activeChapterId = chapterId;
      for (var id in navLinkMap) {
        if (!Object.prototype.hasOwnProperty.call(navLinkMap, id)) continue;
        var link = navLinkMap[id];
        var isCurrent = id === chapterId;
        link.classList.toggle("is-current", isCurrent);
        if (isCurrent) {
          link.setAttribute("aria-current", "location");
          // 窄屏横向滚动条内自动居中显示当前章节，绝不干扰页面纵向滚动
          if (dom.chapterNav && dom.chapterNav.scrollWidth > dom.chapterNav.clientWidth) {
            var targetLeft = link.offsetLeft - (dom.chapterNav.clientWidth - link.offsetWidth) / 2;
            dom.chapterNav.scrollLeft = Math.max(0, targetLeft);
          }
        } else {
          link.removeAttribute("aria-current");
        }
      }
    }

    // 渲染重构后的视觉图例速览卡（强化「从哪开始看」主视觉动线区 + 蓝/黄/绿语义色点）
    function renderGuideTip() {
      var tip = DATA.guideTip;
      if (!tip || !dom.guideTipHost) return;

      var card = el("div", "legend-card");

      var head = el("div", "legend-head");
      var headMain = el("div", "legend-head-main");
      var iconBox = el("span", "legend-icon");
      iconBox.appendChild(buildBookIcon());
      headMain.appendChild(iconBox);
      headMain.appendChild(el("h2", "legend-title", tip.title));
      head.appendChild(headMain);
      head.appendChild(el("span", "legend-quick-pill", "先扫一眼 · 3 秒上手"));
      card.appendChild(head);

      var items = tip.items || [];
      if (items.length > 0) {
        var flowBox = el("div", "legend-flow-box");
        var flowBadge = el("span", "legend-flow-badge");
        flowBadge.appendChild(buildFlowArrowIcon());
        flowBadge.appendChild(el("span", "", "看图顺序"));
        flowBox.appendChild(flowBadge);

        var flow = el("p", "legend-flow");
        appendSegments(flow, items[0].segments || [{ text: items[0].plainText }], false, true);
        flowBox.appendChild(flow);
        card.appendChild(flowBox);
      }

      if (items.length > 1) {
        var tones = ["blue", "amber", "green"];
        var swatches = el("ul", "legend-swatches");
        for (var i = 1; i < items.length; i += 1) {
          var tone = tones[i - 1] || "blue";
          var li = el("li", "legend-swatch is-" + tone);
          li.appendChild(el("span", "swatch-dot"));
          var copy = el("div", "swatch-copy");
          appendSegments(copy, items[i].segments || [{ text: items[i].plainText }], true, false);
          li.appendChild(copy);
          swatches.appendChild(li);
        }
        card.appendChild(swatches);
      }

      dom.guideTipHost.appendChild(card);
    }

    function buildCodeBlock(spec) {
      var box = el("div", "code-box");
      box.dataset.codeId = spec.id;

      var head = el("div", "code-box-head");
      var meta = el("div", "code-box-meta");
      meta.appendChild(el("span", "code-box-label", CODE_LABELS[spec.id] || spec.lang || "纯文本配置"));
      head.appendChild(meta);

      var copyBtn = el("button", "code-copy-btn");
      copyBtn.type = "button";
      copyBtn.dataset.copyTarget = spec.id;

      var iconStack = el("span", "copy-icon-stack");
      iconStack.appendChild(buildCopyIcon());
      iconStack.appendChild(buildCheckIcon());
      var labelSpan = el("span", "", spec.copyLabel || "复制");
      copyBtn.appendChild(iconStack);
      copyBtn.appendChild(labelSpan);

      copyBtn.addEventListener("click", function () {
        copyText(spec.content).then(function () {
          copyBtn.classList.add("is-copied");
          labelSpan.textContent = "已复制";
          var toastText = spec.id === "appstore-url" ? "已复制软件源地址" : "已复制 3 行防回弹规则";
          showStatusToast(toastText);
          window.clearTimeout(copyBtn._resetTimer);
          copyBtn._resetTimer = window.setTimeout(function () {
            copyBtn.classList.remove("is-copied");
            labelSpan.textContent = spec.copyLabel || "复制";
          }, 2000);
        }).catch(function () {
          labelSpan.textContent = "请长按复制";
          showStatusToast("当前环境不支持自动复制，请长按代码选中复制");
          window.setTimeout(function () {
            labelSpan.textContent = spec.copyLabel || "复制";
          }, 2200);
        });
      });

      head.appendChild(copyBtn);
      box.appendChild(head);

      var pre = el("pre", "code-box-pre");
      pre.setAttribute("translate", "no");
      pre.setAttribute("tabindex", "0");
      pre.setAttribute("role", "region");
      pre.setAttribute("aria-label", CODE_LABELS[spec.id] || "可复制代码块");
      pre.appendChild(el("code", "", spec.content));
      box.appendChild(pre);

      return box;
    }

    // 计算当前视口下的基准适应宽度与最大超清缩放上限（最高可达 5.5×~8×，超小字也能怼屏看清）
    function computeLightboxFitWidth() {
      var stage = dom.lightboxStage;
      var pad = stage.clientWidth <= 480 ? 24 : 36;
      var available = Math.max(240, stage.clientWidth - pad);
      var natW = state.imgNaturalWidth || dom.lightboxImg.naturalWidth || available;
      return Math.min(available, natW);
    }

    function computeMaxZoomScale() {
      var fitW = state.fitWidth || computeLightboxFitWidth();
      var natW = state.imgNaturalWidth || dom.lightboxImg.naturalWidth || fitW;
      // 保证至少能放大至屏幕宽的 5.5 倍，或原图像素的 2.4 倍（取较大者，上限 9 倍）
      return Math.min(9, Math.max(5.5, (natW * 2.4) / Math.max(1, fitW)));
    }

    // 实时同步灯箱缩放控件、可拖拽状态与底部操作指引
    function syncLightboxPanHint() {
      if (!state.lightboxOpen) return;
      var stage = dom.lightboxStage;
      var maxScale = computeMaxZoomScale();
      var isZoomed = state.zoomScale > 1.02;
      var canPan =
        stage.scrollWidth > stage.clientWidth + 2 || stage.scrollHeight > stage.clientHeight + 2;

      dom.lightbox.classList.toggle("is-actual-size", isZoomed);
      dom.lightbox.classList.toggle("is-pannable", canPan);

      var pct = Math.round(state.zoomScale * 100);
      dom.lightboxZoomBtn.textContent = pct + "%";
      dom.lightboxZoomBtn.setAttribute("aria-pressed", String(isZoomed));
      if (dom.lightboxZoomOutBtn) dom.lightboxZoomOutBtn.disabled = state.zoomScale <= 1.01;
      if (dom.lightboxZoomInBtn) dom.lightboxZoomInBtn.disabled = state.zoomScale >= maxScale - 0.02;

      if (!dom.lightboxHint) return;
      var isCoarse =
        typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
      if (isZoomed) {
        dom.lightboxHint.textContent = isCoarse
          ? "单指拖动 · 双指可继续放大 · 点顶部 +/- 精调"
          : "左键拖动平移 · 点图或 +/- 继续放大 · Ctrl+滚轮无级缩放";
      } else {
        dom.lightboxHint.textContent = isCoarse
          ? "轻点图面或双指张开持续放大 · 单指上下滑动"
          : "点击图面放大 · 按住左键拖拽 · Ctrl+滚轮或 +/- 自由缩放";
      }
    }

    // 以指定视口焦点坐标 (clientX, clientY) 为中心无级缩放并自动保持锚点不动
    function setLightboxZoom(nextScale, focalClientX, focalClientY) {
      if (!state.lightboxOpen) return;
      var stage = dom.lightboxStage;
      var img = dom.lightboxImg;
      var fitW = state.fitWidth || computeLightboxFitWidth();
      state.fitWidth = fitW;

      var maxScale = computeMaxZoomScale();
      var clamped = Math.min(maxScale, Math.max(1, nextScale));
      if (Math.abs(clamped - 1) < 0.02) clamped = 1;

      var stageRect = stage.getBoundingClientRect();
      var imgRect = img.getBoundingClientRect();
      var hasFocal = typeof focalClientX === "number" && typeof focalClientY === "number";
      var focusX = hasFocal ? focalClientX : stageRect.left + stageRect.width / 2;
      var focusY = hasFocal ? focalClientY : stageRect.top + stageRect.height / 2;

      var relX = imgRect.width > 0 ? Math.min(1, Math.max(0, (focusX - imgRect.left) / imgRect.width)) : 0.5;
      var relY = imgRect.height > 0 ? Math.min(1, Math.max(0, (focusY - imgRect.top) / imgRect.height)) : 0.18;
      var viewOffsetX = focusX - stageRect.left;
      var viewOffsetY = focusY - stageRect.top;

      state.zoomScale = clamped;
      var isZoomed = clamped > 1.02;
      dom.lightbox.classList.toggle("is-actual-size", isZoomed);

      if (isZoomed) {
        var targetWidth = Math.round(fitW * clamped);
        img.style.width = targetWidth + "px";
        img.style.maxWidth = "none";
      } else {
        img.style.width = "";
        img.style.maxWidth = "";
      }

      if (isZoomed) {
        var newLeft = img.offsetLeft + img.offsetWidth * relX - viewOffsetX;
        var newTop = img.offsetTop + img.offsetHeight * relY - viewOffsetY;
        stage.scrollLeft = Math.max(0, newLeft);
        stage.scrollTop = Math.max(0, newTop);
      } else {
        stage.scrollLeft = 0;
        stage.scrollTop = 0;
      }

      syncLightboxPanHint();
    }

    // 递进点击缩放：100% -> 220% -> 380% -> 100%，点哪里就放大哪里
    function cycleLightboxZoom(clickEvent) {
      var cur = state.zoomScale;
      var maxScale = computeMaxZoomScale();
      var cx = clickEvent && typeof clickEvent.clientX === "number" ? clickEvent.clientX : null;
      var cy = clickEvent && typeof clickEvent.clientY === "number" ? clickEvent.clientY : null;

      if (cur < 1.9) {
        setLightboxZoom(Math.min(2.2, maxScale), cx, cy);
      } else if (cur < 3.4 && maxScale > 3.0) {
        setLightboxZoom(Math.min(3.8, maxScale), cx, cy);
      } else {
        setLightboxZoom(1, null, null);
      }
    }

    function stepLightboxZoom(direction) {
      var factor = direction > 0 ? 1.4 : 1 / 1.4;
      setLightboxZoom(state.zoomScale * factor, null, null);
    }

    function resetPanState() {
      if (panState.active && panState.pointerId !== null) {
        try {
          dom.lightboxStage.releasePointerCapture(panState.pointerId);
        } catch (_) {
          // 忽略已释放的指针捕获
        }
      }
      panState.active = false;
      panState.pointerId = null;
      panState.dragged = false;
      pinchState.active = false;
      dom.lightbox.classList.remove("is-dragging");
    }

    // 打开原生 <dialog> Top-Layer 灯箱，并记录触发元素用于关闭后精准归还焦点
    function openLightbox(chapter, triggerEl) {
      var imgSpec = chapter.images[state.layout] || chapter.images.landscape;
      state.lastTriggerEl = triggerEl || document.activeElement;
      state.imgNaturalWidth = imgSpec.width || 0;
      state.imgNaturalHeight = imgSpec.height || 0;
      dom.lightboxCaption.textContent = chapter.title;
      dom.lightboxImg.src = imgSpec.src;
      dom.lightboxImg.width = imgSpec.width;
      dom.lightboxImg.height = imgSpec.height;
      dom.lightboxImg.alt = imgSpec.alt;
      dom.lightboxImg.style.width = "";
      dom.lightboxImg.style.maxWidth = "";

      state.zoomScale = 1;
      state.fitWidth = 0;
      state.lightboxOpen = true;
      resetPanState();
      dom.lightbox.classList.remove("is-actual-size", "is-pannable");
      dom.body.classList.add("is-lightbox-open");

      if (typeof dom.lightbox.showModal === "function") {
        if (!dom.lightbox.open) dom.lightbox.showModal();
      } else {
        dom.lightbox.setAttribute("open", "");
      }

      dom.lightboxStage.scrollTop = 0;
      dom.lightboxStage.scrollLeft = 0;
      window.requestAnimationFrame(function () {
        state.fitWidth = computeLightboxFitWidth();
        syncLightboxPanHint();
      });
      dom.lightboxCloseBtn.focus();
    }

    function finalizeLightboxClose() {
      resetPanState();
      state.lightboxOpen = false;
      state.zoomScale = 1;
      dom.lightboxImg.style.width = "";
      dom.lightboxImg.style.maxWidth = "";
      dom.body.classList.remove("is-lightbox-open");
      if (state.lastTriggerEl && typeof state.lastTriggerEl.focus === "function") {
        state.lastTriggerEl.focus();
      }
      state.lastTriggerEl = null;
    }

    function closeLightbox() {
      if (!state.lightboxOpen) return;
      if (typeof dom.lightbox.close === "function" && dom.lightbox.open) {
        dom.lightbox.close();
      } else {
        dom.lightbox.removeAttribute("open");
        finalizeLightboxClose();
      }
    }

    function renderChapters() {
      DATA.chapters.forEach(function (chapter, idx) {
        var sec = el("section", "chapter-block");
        sec.id = "chapter-" + chapter.id;
        sec.dataset.chapterId = chapter.id;

        var header = el("div", "chapter-header");
        header.appendChild(el("span", "chapter-step-tag", "STEP 0" + chapter.index));
        header.appendChild(el("h2", "chapter-heading", chapter.title));
        sec.appendChild(header);

        if (chapter.callout) {
          var tone = chapter.callout.tone || "blue";
          var note = el("div", "chapter-note is-" + tone);
          var noteIcon = el("span", "chapter-note-icon");
          noteIcon.appendChild(buildNoteIcon(chapter.id, tone));
          note.appendChild(noteIcon);

          var body = el("p", "chapter-note-body");
          appendSegments(body, chapter.callout.segments || [{ text: chapter.callout.text }], false);
          note.appendChild(body);
          sec.appendChild(note);
        }

        if (chapter.codeBlock) {
          sec.appendChild(buildCodeBlock(chapter.codeBlock));
        }

        var figure = el("figure", "poster-figure");
        var trigger = el("button", "poster-trigger");
        trigger.type = "button";
        trigger.setAttribute("aria-label", "全屏放大查看：" + chapter.title);

        var imgSpec = chapter.images[state.layout] || chapter.images.landscape;
        var img = document.createElement("img");
        img.className = "poster-img";
        img.src = imgSpec.src;
        img.width = imgSpec.width;
        img.height = imgSpec.height;
        img.alt = imgSpec.alt;
        img.loading = idx === 0 ? "eager" : "lazy";
        img.decoding = "async";

        var zoomChip = el("span", "poster-zoom-chip");
        zoomChip.setAttribute("aria-hidden", "true");
        zoomChip.appendChild(buildZoomIcon());
        zoomChip.appendChild(el("span", "", "放大细看"));

        trigger.appendChild(img);
        trigger.appendChild(zoomChip);
        trigger.addEventListener("click", function () {
          openLightbox(chapter, trigger);
        });

        var caption = el("figcaption", "poster-hint");
        caption.appendChild(el("span", "", "轻点图解可全屏放大或查看原图细节"));
        var dimMeta = el("span", "poster-hint-meta", imgSpec.width + " × " + imgSpec.height);
        caption.appendChild(dimMeta);

        figure.appendChild(trigger);
        figure.appendChild(caption);
        sec.appendChild(figure);

        chapterPosterRefs.push({ chapter: chapter, img: img, dimMeta: dimMeta, sec: sec });
        dom.chaptersHost.appendChild(sec);
      });
    }

    function applyLayout(targetLayout, shouldSyncUrl) {
      var mode = targetLayout === "portrait" ? "portrait" : "landscape";
      state.layout = mode;
      dom.body.dataset.layout = mode;
      if (dom.layoutSwitcher) dom.layoutSwitcher.dataset.active = mode;

      var isLandscape = mode === "landscape";
      dom.layoutLandscapeBtn.classList.toggle("is-active", isLandscape);
      dom.layoutLandscapeBtn.setAttribute("aria-selected", String(isLandscape));
      dom.layoutLandscapeBtn.setAttribute("tabindex", isLandscape ? "0" : "-1");
      dom.layoutPortraitBtn.classList.toggle("is-active", !isLandscape);
      dom.layoutPortraitBtn.setAttribute("aria-selected", String(!isLandscape));
      dom.layoutPortraitBtn.setAttribute("tabindex", isLandscape ? "-1" : "0");

      chapterPosterRefs.forEach(function (entry) {
        var imgSpec = entry.chapter.images[mode] || entry.chapter.images.landscape;
        if (entry.img.getAttribute("src") !== imgSpec.src) {
          entry.img.src = imgSpec.src;
        }
        entry.img.width = imgSpec.width;
        entry.img.height = imgSpec.height;
        entry.img.alt = imgSpec.alt;
        if (entry.dimMeta) {
          entry.dimMeta.textContent = imgSpec.width + " × " + imgSpec.height;
        }
      });

      if (shouldSyncUrl) {
        syncLayoutToUrl(mode);
      }
    }

    // 监听视口当前阅读章节，实时联动顶部速跳导航
    function bindChapterObserver() {
      if (typeof window.IntersectionObserver !== "function" || !chapterPosterRefs.length) return;
      var observer = new IntersectionObserver(
        function (entries) {
          for (var i = 0; i < entries.length; i += 1) {
            if (entries[i].isIntersecting) {
              var id = entries[i].target.dataset.chapterId;
              if (id) setCurrentChapterNav(id);
            }
          }
        },
        { rootMargin: "-12% 0px -55% 0px", threshold: 0 }
      );
      chapterPosterRefs.forEach(function (entry) {
        observer.observe(entry.sec);
      });
    }

    // 绑定标题与交互事件
    dom.docTitle.textContent = DATA.title || "iOS虚拟定位";
    document.title = DATA.title || "iOS虚拟定位";

    dom.layoutLandscapeBtn.addEventListener("click", function () {
      applyLayout("landscape", true);
    });
    dom.layoutPortraitBtn.addEventListener("click", function () {
      applyLayout("portrait", true);
    });

    // 支持 Tablist 左右方向键切换版式（遵循 ARIA APG）
    dom.layoutSwitcher.addEventListener("keydown", function (ev) {
      if (ev.key === "ArrowLeft" || ev.key === "ArrowRight") {
        ev.preventDefault();
        var nextMode = state.layout === "landscape" ? "portrait" : "landscape";
        applyLayout(nextMode, true);
        (nextMode === "landscape" ? dom.layoutLandscapeBtn : dom.layoutPortraitBtn).focus();
      }
    });

    dom.lightboxCloseBtn.addEventListener("click", closeLightbox);
    dom.lightboxZoomBtn.addEventListener("click", function () {
      if (state.zoomScale > 1.02) {
        setLightboxZoom(1, null, null);
      } else {
        setLightboxZoom(2.2, null, null);
      }
    });
    if (dom.lightboxZoomInBtn) {
      dom.lightboxZoomInBtn.addEventListener("click", function () {
        stepLightboxZoom(1);
      });
    }
    if (dom.lightboxZoomOutBtn) {
      dom.lightboxZoomOutBtn.addEventListener("click", function () {
        stepLightboxZoom(-1);
      });
    }

    // 桌面端 Ctrl/Cmd + 滚轮 或 触控板捏合（wheel ctrlKey）定点无级缩放
    dom.lightboxStage.addEventListener(
      "wheel",
      function (ev) {
        if (!state.lightboxOpen || !(ev.ctrlKey || ev.metaKey)) return;
        ev.preventDefault();
        var factor = Math.exp(-ev.deltaY * 0.006);
        setLightboxZoom(state.zoomScale * factor, ev.clientX, ev.clientY);
      },
      { passive: false }
    );

    // 移动端双指实时捏合无级缩放（仅双指介入，单指完全放行原生惯性滚动）
    function getTouchDistance(t1, t2) {
      return Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
    }

    dom.lightboxStage.addEventListener(
      "touchstart",
      function (ev) {
        if (!state.lightboxOpen) return;
        if (ev.touches.length === 2) {
          ev.preventDefault();
          var t1 = ev.touches[0];
          var t2 = ev.touches[1];
          pinchState.active = true;
          pinchState.startDist = Math.max(12, getTouchDistance(t1, t2));
          pinchState.startScale = state.zoomScale;
          panState.suppressClickUntil = performance.now() + 450;
        }
      },
      { passive: false }
    );

    dom.lightboxStage.addEventListener(
      "touchmove",
      function (ev) {
        if (!pinchState.active || ev.touches.length !== 2) return;
        ev.preventDefault();
        var t1 = ev.touches[0];
        var t2 = ev.touches[1];
        var dist = Math.max(12, getTouchDistance(t1, t2));
        var midX = (t1.clientX + t2.clientX) / 2;
        var midY = (t1.clientY + t2.clientY) / 2;
        setLightboxZoom(pinchState.startScale * (dist / pinchState.startDist), midX, midY);
        panState.suppressClickUntil = performance.now() + 450;
      },
      { passive: false }
    );

    dom.lightboxStage.addEventListener("touchend", function (ev) {
      if (pinchState.active && ev.touches.length < 2) {
        pinchState.active = false;
        panState.suppressClickUntil = performance.now() + 360;
      }
    });

    // 禁用图片原生拖拽保存阴影，避免干扰左键平移
    dom.lightboxImg.addEventListener("dragstart", function (ev) {
      ev.preventDefault();
    });

    // 桌面端鼠标左键 1:1 抓手拖拽平移（仅确认位移 >= 5px 才开启指针捕获，绝不劫持子元素图片单击）
    dom.lightboxStage.addEventListener("pointerdown", function (ev) {
      if (!state.lightboxOpen || ev.pointerType !== "mouse" || ev.button !== 0) return;
      var stage = dom.lightboxStage;
      var canPan =
        stage.scrollWidth > stage.clientWidth + 2 || stage.scrollHeight > stage.clientHeight + 2;
      if (!canPan) return;

      panState.active = true;
      panState.pointerId = ev.pointerId;
      panState.startX = ev.clientX;
      panState.startY = ev.clientY;
      panState.scrollLeft = stage.scrollLeft;
      panState.scrollTop = stage.scrollTop;
      panState.dragged = false;
    });

    window.addEventListener("pointermove", function (ev) {
      if (!panState.active || ev.pointerId !== panState.pointerId) return;
      var dx = ev.clientX - panState.startX;
      var dy = ev.clientY - panState.startY;
      if (!panState.dragged && Math.hypot(dx, dy) >= 5) {
        panState.dragged = true;
        dom.lightbox.classList.add("is-dragging");
        try {
          dom.lightboxStage.setPointerCapture(ev.pointerId);
        } catch (_) {
          // 忽略不支持指针捕获的浏览器
        }
      }
      if (panState.dragged) {
        ev.preventDefault();
        dom.lightboxStage.scrollLeft = panState.scrollLeft - dx;
        dom.lightboxStage.scrollTop = panState.scrollTop - dy;
      }
    });

    function endStagePan(ev) {
      if (!panState.active || (ev && ev.pointerId !== panState.pointerId)) return;
      if (panState.dragged) {
        panState.suppressClickUntil = performance.now() + 260;
      }
      resetPanState();
    }

    window.addEventListener("pointerup", endStagePan);
    window.addEventListener("pointercancel", endStagePan);
    dom.lightboxStage.addEventListener("lostpointercapture", endStagePan);

    dom.lightboxImg.addEventListener("click", function (ev) {
      ev.stopPropagation();
      if (performance.now() < panState.suppressClickUntil) return;
      cycleLightboxZoom(ev);
    });
    dom.lightboxStage.addEventListener("click", function (ev) {
      if (performance.now() < panState.suppressClickUntil) return;
      if (ev.target === dom.lightboxStage) closeLightbox();
    });
    dom.lightbox.addEventListener("click", function (ev) {
      if (performance.now() < panState.suppressClickUntil) return;
      if (ev.target === dom.lightbox) closeLightbox();
    });
    dom.lightbox.addEventListener("keydown", function (ev) {
      if (!state.lightboxOpen) return;
      var step = 96;
      if (ev.key === "+" || ev.key === "=") {
        ev.preventDefault();
        stepLightboxZoom(1);
      } else if (ev.key === "-" || ev.key === "_") {
        ev.preventDefault();
        stepLightboxZoom(-1);
      } else if (ev.key === "0") {
        ev.preventDefault();
        setLightboxZoom(1, null, null);
      } else if (ev.key === "ArrowUp") {
        ev.preventDefault();
        dom.lightboxStage.scrollTop -= step;
      } else if (ev.key === "ArrowDown") {
        ev.preventDefault();
        dom.lightboxStage.scrollTop += step;
      } else if (ev.key === "ArrowLeft") {
        ev.preventDefault();
        dom.lightboxStage.scrollLeft -= step;
      } else if (ev.key === "ArrowRight") {
        ev.preventDefault();
        dom.lightboxStage.scrollLeft += step;
      }
    });
    dom.lightbox.addEventListener("close", finalizeLightboxClose);
    dom.lightboxImg.addEventListener("load", function () {
      if (!state.lightboxOpen) return;
      state.fitWidth = computeLightboxFitWidth();
      if (state.zoomScale > 1.02) {
        setLightboxZoom(state.zoomScale, null, null);
      } else {
        syncLightboxPanHint();
      }
    });
    window.addEventListener("resize", function () {
      if (!state.lightboxOpen) return;
      state.fitWidth = computeLightboxFitWidth();
      if (state.zoomScale > 1.02) {
        setLightboxZoom(state.zoomScale, null, null);
      } else {
        syncLightboxPanHint();
      }
    });

    renderChapterNav();
    renderGuideTip();
    renderChapters();
    applyLayout(state.layout, false);
    bindChapterObserver();
  }

  var api = {
    resolveDefaultLayout: resolveDefaultLayout,
  };

  global.IrelocDoc = api;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", initDocumentPage, { once: true });
    } else {
      initDocumentPage();
    }
  }
})(typeof window !== "undefined" ? window : globalThis);
