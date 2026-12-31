from __future__ import annotations

import json
import re
import shutil
import subprocess
from html.parser import HTMLParser
from pathlib import Path

import pytest
from httpx import ASGITransport, AsyncClient

from app.api import create_app

REPO_ROOT = Path(__file__).resolve().parents[1]
STATIC_DIR = REPO_ROOT / "static"
IRELOC_HTML = STATIC_DIR / "ireloc.html"
IRELOC_DATA_JS = STATIC_DIR / "ireloc-data.js"
IRELOC_JS = STATIC_DIR / "ireloc.js"
IRELOC_CSS = STATIC_DIR / "ireloc.css"
IRELOC_ASSETS_DIR = STATIC_DIR / "assets" / "ireloc"

EXPECTED_POSTERS = {
    "/static/assets/ireloc/ch1-landscape.webp",
    "/static/assets/ireloc/ch2-landscape.webp",
    "/static/assets/ireloc/ch3-landscape.webp",
    "/static/assets/ireloc/ch4-landscape.webp",
    "/static/assets/ireloc/ch1-portrait.webp",
    "/static/assets/ireloc/ch2-portrait.webp",
    "/static/assets/ireloc/ch3-portrait.webp",
    "/static/assets/ireloc/ch4-portrait.webp",
}


class _HtmlSecurityAndAssetParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.static_refs: set[str] = set()
        self.non_static_asset_refs: list[tuple[str, str, str]] = []
        self.inline_event_attrs: list[tuple[str, str]] = []
        self.inline_style_attrs: list[str] = []
        self.javascript_urls: list[tuple[str, str, str]] = []
        self.style_tags: int = 0
        self.scripts_without_src: int = 0
        self.inline_script_bodies: list[str] = []
        self.forbidden_tags: list[str] = []
        self._in_script = False
        self._script_buf: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        tag_l = tag.lower()
        attr_map: dict[str, str] = {}
        for name, value in attrs:
            name_l = name.lower()
            val = value or ""
            attr_map[name_l] = val
            if name_l.startswith("on"):
                self.inline_event_attrs.append((tag_l, name_l))
            if name_l == "style":
                self.inline_style_attrs.append(tag_l)
            if name_l in {"href", "src", "action", "formaction"} and val.strip().lower().startswith(
                "javascript:"
            ):
                self.javascript_urls.append((tag_l, name_l, val))

        if tag_l == "style":
            self.style_tags += 1

        if tag_l in {"input", "textarea", "select", "canvas", "video"}:
            self.forbidden_tags.append(tag_l)

        if tag_l == "script":
            self._in_script = True
            self._script_buf = []
            src = attr_map.get("src", "").strip()
            if not src:
                self.scripts_without_src += 1
            elif src.startswith("/static/"):
                self.static_refs.add(src)
            else:
                self.non_static_asset_refs.append((tag_l, "src", src))
        elif tag_l == "link":
            href = attr_map.get("href", "").strip()
            if href.startswith("/static/"):
                self.static_refs.add(href)
            elif href and not href.startswith(("http://", "https://", "#")):
                self.non_static_asset_refs.append((tag_l, "href", href))
        elif tag_l == "img":
            src = attr_map.get("src", "").strip()
            if src.startswith("/static/"):
                self.static_refs.add(src)
            elif src:
                self.non_static_asset_refs.append((tag_l, "src", src))
        elif tag_l == "source":
            srcset = attr_map.get("srcset", "").strip()
            for candidate in srcset.split(","):
                url = candidate.strip().split(" ")[0]
                if not url:
                    continue
                if url.startswith("/static/"):
                    self.static_refs.add(url)
                else:
                    self.non_static_asset_refs.append((tag_l, "srcset", url))

    def handle_data(self, data: str) -> None:
        if self._in_script:
            self._script_buf.append(data)

    def handle_endtag(self, tag: str) -> None:
        if tag.lower() == "script" and self._in_script:
            body = "".join(self._script_buf).strip()
            if body:
                self.inline_script_bodies.append(body)
            self._in_script = False
            self._script_buf = []


def _parse_ireloc_html() -> _HtmlSecurityAndAssetParser:
    parser = _HtmlSecurityAndAssetParser()
    parser.feed(IRELOC_HTML.read_text(encoding="utf-8"))
    parser.close()
    return parser


def _extract_data_static_paths() -> set[str]:
    text = IRELOC_DATA_JS.read_text(encoding="utf-8")
    return set(re.findall(r'"(/static/assets/ireloc/[A-Za-z0-9_.-]+\.webp)"', text))


def _run_node_json(script: str) -> dict:
    node_bin = shutil.which("node")
    assert node_bin is not None, "Node.js is required to verify ireloc frontend logic"
    proc = subprocess.run(
        [node_bin, "-e", script],
        cwd=str(REPO_ROOT),
        capture_output=True,
        text=True,
        encoding="utf-8",
        check=False,
    )
    assert proc.returncode == 0, (
        f"Node script failed:\nSTDOUT:\n{proc.stdout}\nSTDERR:\n{proc.stderr}"
    )
    return json.loads(proc.stdout)


@pytest.mark.asyncio
async def test_ireloc_routes_return_200_html_and_complete_security_headers(
    redis_client, settings
) -> None:
    app = create_app(settings=settings, redis_client=redis_client, start_pollers=False)

    async with AsyncClient(transport=ASGITransport(app=app), base_url="https://testserver") as client:
        for path in ("/ireloc", "/ireloc/"):
            response = await client.get(path)
            assert response.status_code == 200, f"{path} returned {response.status_code}"
            assert response.headers["content-type"].lower().startswith("text/html")
            assert "charset=utf-8" in response.headers["content-type"].lower()
            assert "iOS虚拟定位" in response.text

            assert response.headers["cache-control"] == "no-store, max-age=0"
            assert response.headers["x-content-type-options"] == "nosniff"
            assert response.headers["x-frame-options"] == "DENY"
            assert response.headers["referrer-policy"] == "no-referrer"
            assert response.headers["permissions-policy"] == "camera=(), microphone=(), geolocation=()"
            assert response.headers["x-robots-tag"].startswith("noindex")
            assert "access-control-allow-origin" not in response.headers

            csp = response.headers["content-security-policy"]
            assert "default-src 'self'" in csp
            assert "script-src 'self'" in csp
            assert "style-src 'self'" in csp
            assert "img-src 'self' data: blob:" in csp
            assert "object-src 'none'" in csp
            assert "base-uri 'none'" in csp
            assert "form-action 'self'" in csp
            assert "frame-ancestors 'none'" in csp
            assert "'unsafe-inline'" not in csp
            assert "'unsafe-eval'" not in csp


@pytest.mark.asyncio
async def test_ireloc_all_static_assets_exist_on_disk_and_return_http_200(
    redis_client, settings
) -> None:
    parser = _parse_ireloc_html()
    assert not parser.non_static_asset_refs, (
        f"ireloc.html contains non-/static/ asset refs: {parser.non_static_asset_refs}"
    )

    html_refs = parser.static_refs
    assert html_refs == {
        "/static/ireloc.css",
        "/static/ireloc-data.js",
        "/static/ireloc.js",
    }, f"Unexpected static refs in minimalist ireloc.html: {sorted(html_refs)}"

    data_refs = _extract_data_static_paths()
    disk_webp_refs = {
        f"/static/assets/ireloc/{p.name}" for p in sorted(IRELOC_ASSETS_DIR.glob("*.webp"))
    }
    all_disk_files = {p.name for p in IRELOC_ASSETS_DIR.iterdir() if p.is_file()}

    assert data_refs == EXPECTED_POSTERS, (
        f"ireloc-data.js poster refs mismatch: got {sorted(data_refs)}"
    )
    assert disk_webp_refs == EXPECTED_POSTERS, (
        f"Disk webp files mismatch (stale step/overview files left behind?): {sorted(disk_webp_refs)}"
    )
    assert len(all_disk_files) == 8, f"Expected exactly 8 poster files, found: {sorted(all_disk_files)}"

    all_refs = sorted(html_refs | data_refs)
    for url_path in all_refs:
        rel = url_path.removeprefix("/static/")
        disk_path = STATIC_DIR / rel
        assert disk_path.is_file(), f"Missing static file on disk: {disk_path}"
        assert disk_path.stat().st_size > 0, f"Empty static file on disk: {disk_path}"

    app = create_app(settings=settings, redis_client=redis_client, start_pollers=False)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="https://testserver") as client:
        for url_path in all_refs:
            res = await client.get(url_path)
            assert res.status_code == 200, f"Asset {url_path} returned HTTP {res.status_code}"
            assert len(res.content) > 0, f"Asset {url_path} returned empty body"
            if url_path.startswith("/static/assets/ireloc/") and url_path.endswith(".webp"):
                assert res.headers["cache-control"] == "public, max-age=86400"
                assert res.headers["content-type"].lower().startswith("image/webp")
            else:
                assert res.headers["cache-control"] == "no-store, max-age=0"


def test_ireloc_html_css_and_js_enforce_strict_csp_and_zero_bloat() -> None:
    parser = _parse_ireloc_html()
    assert parser.style_tags == 0, "ireloc.html must not contain <style> tags (CSP style-src 'self')"
    assert parser.inline_style_attrs == [], (
        f"ireloc.html must not contain inline style= attributes: {parser.inline_style_attrs}"
    )
    assert parser.scripts_without_src == 0, "ireloc.html must not contain inline <script> blocks"
    assert parser.inline_script_bodies == [], (
        f"ireloc.html must not contain inline script code: {parser.inline_script_bodies}"
    )
    assert parser.inline_event_attrs == [], (
        f"ireloc.html must not contain inline on*= handlers: {parser.inline_event_attrs}"
    )
    assert parser.javascript_urls == [], (
        f"ireloc.html must not contain javascript: URLs: {parser.javascript_urls}"
    )
    assert parser.forbidden_tags == [], (
        f"Minimalist doc page must not contain form/media bloat tags: {parser.forbidden_tags}"
    )

    js_source = IRELOC_JS.read_text(encoding="utf-8")
    for forbidden in (
        "innerHTML",
        "outerHTML",
        "insertAdjacentHTML",
        "document.write",
        "eval(",
        "new Function",
        'setAttribute("style"',
        "setAttribute('style'",
        "udid-vault",
        "runConfigSurgery",
        "requestPictureInPicture",
        "RelaySound",
    ):
        assert forbidden not in js_source, f"Forbidden DOM/CSP or legacy bloat token in ireloc.js: {forbidden}"

    data_source = IRELOC_DATA_JS.read_text(encoding="utf-8")
    assert "<script" not in data_source.lower()
    assert "onclick=" not in data_source.lower()

    css_source = IRELOC_CSS.read_text(encoding="utf-8")
    assert not re.search(r"(?<!:where\()button:not\(", css_source)


def test_ireloc_data_feishu_parity_and_dual_layout_resolution() -> None:
    report = _run_node_json(
        r"""
        const data = require('./static/ireloc-data.js');
        const doc = require('./static/ireloc.js');
        const ch = data.chapters;
        const ch4RedMarks = (ch[3].callout.segments || [])
          .filter((s) => s.highlight === 'red')
          .map((s) => s.text);

        console.log(JSON.stringify({
          title: data.title,
          defaultLayout: data.defaultLayout,
          hasBreakpoint: Object.prototype.hasOwnProperty.call(data, 'defaultBreakpointPx'),
          layoutIds: data.layouts.map((l) => l.id),
          tipEmoji: data.guideTip.emoji,
          tipTitle: data.guideTip.title,
          tipCount: data.guideTip.items.length,
          chapterCount: ch.length,
          chapterTitles: ch.map((c) => c.title),
          ch1HasCallout: Boolean(ch[0].callout),
          ch1HasCode: Boolean(ch[0].codeBlock),
          ch2CalloutTone: ch[1].callout.tone,
          ch2Code: ch[1].codeBlock.content,
          ch3CalloutTone: ch[2].callout.tone,
          ch3HasCode: Boolean(ch[2].codeBlock),
          ch4CalloutTone: ch[3].callout.tone,
          ch4RedMarks,
          ch4CodeLines: ch[3].codeBlock.lines,
          ch4CodeContent: ch[3].codeBlock.content,
          imageMeta: ch.map((c) => ({
            id: c.id,
            landW: c.images.landscape.width,
            landH: c.images.landscape.height,
            portW: c.images.portrait.width,
            portH: c.images.portrait.height,
          })),
          layoutResolution: {
            defaultEmptyQuery: doc.resolveDefaultLayout('', data.defaultLayout),
            defaultUnknownQuery: doc.resolveDefaultLayout('?foo=bar', data.defaultLayout),
            explicitLandscape: doc.resolveDefaultLayout('?layout=landscape', data.defaultLayout),
            explicitPortrait: doc.resolveDefaultLayout('?layout=portrait', data.defaultLayout),
            explicitPortraitWithExtra: doc.resolveDefaultLayout('?a=1&layout=portrait&b=2', data.defaultLayout),
          },
        }));
        """
    )

    html_source = IRELOC_HTML.read_text(encoding="utf-8")
    assert 'data-layout="landscape"' in html_source
    assert 'id="layoutLandscapeBtn"' in html_source

    assert report["title"] == "iOS虚拟定位"
    assert report["defaultLayout"] == "landscape"
    assert report["hasBreakpoint"] is False
    assert report["layoutIds"] == ["landscape", "portrait"]
    assert report["tipEmoji"] == "📖"
    assert "看图小提示" in report["tipTitle"]
    assert report["tipCount"] == 4
    assert report["chapterCount"] == 4
    assert report["chapterTitles"] == [
        "一、获取 UDID 与安装宇宙签（三步一图通）",
        "二、添加软件源并签名安装 iReloc（六步一图通）",
        "三、签名安装 iReloc 与防回弹代理规则设置（六步一图通）",
        "四、小火箭防回弹规则配置与开始定位（六步一图通）",
    ]
    assert report["ch1HasCallout"] is False
    assert report["ch1HasCode"] is False
    assert report["ch2CalloutTone"] == "yellow"
    assert report["ch2Code"] == "https://appstore.1yo.cc/appstore"
    assert report["ch3CalloutTone"] == "blue"
    assert report["ch3HasCode"] is False
    assert report["ch4CalloutTone"] == "yellow"
    assert report["ch4RedMarks"] == ["图 1 中的复制操作换成这个"]
    assert report["ch4CodeLines"] == [
        "DOMAIN-SUFFIX,gs-loc.apple.com,REJECT",
        "DOMAIN-SUFFIX,gs-loc-cn.apple.com,REJECT",
        "DOMAIN-KEYWORD,gs-loc,REJECT",
    ]
    assert report["ch4CodeContent"] == "\n".join(report["ch4CodeLines"])

    for meta in report["imageMeta"]:
        assert meta["landW"] >= 2400 and meta["landH"] >= 2900
        assert meta["portW"] >= 1800 and meta["portH"] >= 4000
        assert meta["portW"] < meta["portH"]

    assert report["layoutResolution"] == {
        "defaultEmptyQuery": "landscape",
        "defaultUnknownQuery": "landscape",
        "explicitLandscape": "landscape",
        "explicitPortrait": "portrait",
        "explicitPortraitWithExtra": "portrait",
    }
