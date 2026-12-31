(function (global) {
  "use strict";

  function resolveDefaultLayout(searchString, defaultLayout) {
    var query = String(searchString || "");
    if (/(?:^\?|&)layout=portrait(?:&|$)/.test(query)) return "portrait";
    if (/(?:^\?|&)layout=landscape(?:&|$)/.test(query)) return "landscape";
    return defaultLayout === "portrait" ? "portrait" : "landscape";
  }

  function initDocumentPage() {
    if (typeof window === "undefined" || typeof document === "undefined") return;
    var DATA = window.IRELOC_GUIDE_DATA;
    if (!DATA) return;

    var SVG_NS = "http://www.w3.org/2000/svg";
    var state = {
      layout: resolveDefaultLayout(window.location.search, DATA.defaultLayout),
      lightboxOpen: false,
      actualSize: false,
    };

    var dom = {
      body: document.body,
      docTitle: document.getElementById("docTitle"),
      layoutLandscapeBtn: document.getElementById("layoutLandscapeBtn"),
      layoutPortraitBtn: document.getElementById("layoutPortraitBtn"),
      guideTipHost: document.getElementById("guideTipHost"),
      chaptersHost: document.getElementById("chaptersHost"),
      lightbox: document.getElementById("imageLightbox"),
      lightboxCaption: document.getElementById("lightboxCaption"),
      lightboxStage: document.getElementById("lightboxStage"),
      lightboxImg: document.getElementById("lightboxImg"),
      lightboxZoomBtn: document.getElementById("lightboxZoomBtn"),
      lightboxCloseBtn: document.getElementById("lightboxCloseBtn"),
    };

    var chapterPosterRefs = [];

    function el(tag, className, text) {
      var node = document.createElement(tag);
      if (className) node.className = className;
      if (text !== undefined && text !== null) node.textContent = String(text);
      return node;
    }

    function buildCopySvg() {
      var svg = document.createElementNS(SVG_NS, "svg");
      svg.setAttribute("viewBox", "0 0 24 24");
      svg.setAttribute("aria-hidden", "true");
      var rect = document.createElementNS(SVG_NS, "rect");
      rect.setAttribute("x", "8");
      rect.setAttribute("y", "8");
      rect.setAttribute("width", "11");
      rect.setAttribute("height", "11");
      rect.setAttribute("rx", "2");
      var path = document.createElementNS(SVG_NS, "path");
      path.setAttribute("d", "M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2");
      svg.appendChild(rect);
      svg.appendChild(path);
      return svg;
    }

    function appendSegments(parent, segments) {
      for (var i = 0; i < segments.length; i += 1) {
        var seg = segments[i];
        if (seg.highlight === "red") {
          parent.appendChild(el("mark", "callout-red-mark", seg.text));
        } else if (seg.bold) {
          parent.appendChild(el("strong", "", seg.text));
        } else {
          parent.appendChild(document.createTextNode(seg.text));
        }
      }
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

    function renderGuideTip() {
      var tip = DATA.guideTip;
      if (!tip || !dom.guideTipHost) return;

      var callout = el("div", "doc-callout is-" + (tip.tone || "blue"));
      callout.appendChild(el("span", "callout-emoji", tip.emoji || ""));

      var content = el("div", "callout-content");
      content.appendChild(el("strong", "callout-title", tip.title));

      var list = el("ol", "callout-list");
      tip.items.forEach(function (item) {
        var li = el("li");
        appendSegments(li, item.segments || [{ text: item.plainText }]);
        list.appendChild(li);
      });
      content.appendChild(list);
      callout.appendChild(content);

      dom.guideTipHost.appendChild(callout);
    }

    function buildCodeBlock(spec) {
      var box = el("div", "code-box");
      box.dataset.codeId = spec.id;

      var head = el("div", "code-box-head");
      head.appendChild(el("span", "code-box-lang", spec.lang || "Plain Text"));

      var copyBtn = el("button", "code-copy-btn");
      copyBtn.type = "button";
      copyBtn.dataset.copyTarget = spec.id;
      var iconSvg = buildCopySvg();
      var labelSpan = el("span", "", spec.copyLabel || "复制");
      copyBtn.appendChild(iconSvg);
      copyBtn.appendChild(labelSpan);

      copyBtn.addEventListener("click", function () {
        copyText(spec.content).then(function () {
          copyBtn.classList.add("is-copied");
          labelSpan.textContent = spec.copiedLabel || "✓ 已复制";
          window.clearTimeout(copyBtn._resetTimer);
          copyBtn._resetTimer = window.setTimeout(function () {
            copyBtn.classList.remove("is-copied");
            labelSpan.textContent = spec.copyLabel || "复制";
          }, 2000);
        }).catch(function () {
          labelSpan.textContent = "请长按复制";
          window.setTimeout(function () {
            labelSpan.textContent = spec.copyLabel || "复制";
          }, 2000);
        });
      });

      head.appendChild(copyBtn);
      box.appendChild(head);

      var pre = el("pre", "code-box-pre");
      pre.appendChild(el("code", "", spec.content));
      box.appendChild(pre);

      return box;
    }

    function openLightbox(chapter) {
      var imgSpec = chapter.images[state.layout] || chapter.images.landscape;
      dom.lightboxCaption.textContent = chapter.title;
      dom.lightboxImg.src = imgSpec.src;
      dom.lightboxImg.width = imgSpec.width;
      dom.lightboxImg.height = imgSpec.height;
      dom.lightboxImg.alt = imgSpec.alt;

      state.actualSize = false;
      state.lightboxOpen = true;
      dom.lightbox.classList.remove("is-actual-size");
      dom.lightboxZoomBtn.setAttribute("aria-pressed", "false");
      dom.lightboxZoomBtn.textContent = "原图尺寸";
      dom.lightbox.hidden = false;
      dom.body.classList.add("is-lightbox-open");
      dom.lightboxStage.scrollTop = 0;
      dom.lightboxStage.scrollLeft = 0;
    }

    function closeLightbox() {
      if (!state.lightboxOpen) return;
      state.lightboxOpen = false;
      dom.lightbox.hidden = true;
      dom.body.classList.remove("is-lightbox-open");
    }

    function toggleLightboxActualSize() {
      state.actualSize = !state.actualSize;
      dom.lightbox.classList.toggle("is-actual-size", state.actualSize);
      dom.lightboxZoomBtn.setAttribute("aria-pressed", String(state.actualSize));
      dom.lightboxZoomBtn.textContent = state.actualSize ? "适应屏幕" : "原图尺寸";
    }

    function renderChapters() {
      DATA.chapters.forEach(function (chapter, idx) {
        if (idx > 0) {
          dom.chaptersHost.appendChild(el("hr", "doc-divider"));
        }

        var sec = el("section", "chapter-block");
        sec.id = "chapter-" + chapter.id;
        sec.appendChild(el("h2", "chapter-heading", chapter.title));

        if (chapter.callout) {
          var callout = el("div", "doc-callout is-" + (chapter.callout.tone || "blue"));
          callout.appendChild(el("span", "callout-emoji", chapter.callout.emoji || ""));
          var content = el("p", "callout-content");
          appendSegments(content, chapter.callout.segments || [{ text: chapter.callout.text }]);
          callout.appendChild(content);
          sec.appendChild(callout);
        }

        if (chapter.codeBlock) {
          sec.appendChild(buildCodeBlock(chapter.codeBlock));
        }

        var figure = el("figure", "poster-figure");
        var trigger = el("button", "poster-trigger");
        trigger.type = "button";
        trigger.setAttribute("aria-label", "点击全屏放大查看：" + chapter.title);

        var imgSpec = chapter.images[state.layout] || chapter.images.landscape;
        var img = document.createElement("img");
        img.className = "poster-img";
        img.src = imgSpec.src;
        img.width = imgSpec.width;
        img.height = imgSpec.height;
        img.alt = imgSpec.alt;
        img.loading = idx === 0 ? "eager" : "lazy";
        img.decoding = "async";

        trigger.appendChild(img);
        trigger.addEventListener("click", function () {
          openLightbox(chapter);
        });

        figure.appendChild(trigger);
        figure.appendChild(el("figcaption", "poster-hint", "点击图片可全屏高清放大查看细节"));
        sec.appendChild(figure);

        chapterPosterRefs.push({ chapter: chapter, img: img });
        dom.chaptersHost.appendChild(sec);
      });
    }

    function applyLayout(targetLayout) {
      var mode = targetLayout === "portrait" ? "portrait" : "landscape";
      state.layout = mode;
      dom.body.dataset.layout = mode;

      var isLandscape = mode === "landscape";
      dom.layoutLandscapeBtn.classList.toggle("is-active", isLandscape);
      dom.layoutLandscapeBtn.setAttribute("aria-selected", String(isLandscape));
      dom.layoutPortraitBtn.classList.toggle("is-active", !isLandscape);
      dom.layoutPortraitBtn.setAttribute("aria-selected", String(!isLandscape));

      chapterPosterRefs.forEach(function (entry) {
        var imgSpec = entry.chapter.images[mode] || entry.chapter.images.landscape;
        if (entry.img.getAttribute("src") !== imgSpec.src) {
          entry.img.src = imgSpec.src;
        }
        entry.img.width = imgSpec.width;
        entry.img.height = imgSpec.height;
        entry.img.alt = imgSpec.alt;
      });
    }

    // Bind controls
    dom.docTitle.textContent = DATA.title || "iOS虚拟定位";
    document.title = DATA.title || "iOS虚拟定位";

    dom.layoutLandscapeBtn.addEventListener("click", function () {
      applyLayout("landscape");
    });
    dom.layoutPortraitBtn.addEventListener("click", function () {
      applyLayout("portrait");
    });

    dom.lightboxCloseBtn.addEventListener("click", closeLightbox);
    dom.lightboxZoomBtn.addEventListener("click", toggleLightboxActualSize);
    dom.lightboxImg.addEventListener("click", function (ev) {
      ev.stopPropagation();
      toggleLightboxActualSize();
    });
    dom.lightboxStage.addEventListener("click", function (ev) {
      if (ev.target === dom.lightboxStage) closeLightbox();
    });
    document.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape") closeLightbox();
    });

    renderGuideTip();
    renderChapters();
    applyLayout(state.layout);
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
