from __future__ import annotations

import re
import shutil
import subprocess
from pathlib import Path

import pytest

from scripts.minify_assets import minify_css, minify_directory, minify_html, minify_js


def test_minify_js_lexical_edge_cases(tmp_path: Path) -> None:
    # 验证 JS 词法状态机保护 URL、正则字面量、除法、嵌套模板字符串与无分号 ASI 换行
    sample = """
    // 顶部中文注释应当清除
    const api = "https://chatwoot.1yo.cc/packs/js/sdk-v3.js";
    const blockInStr = "/* keep me */ // keep me too";
    /* 跨行块注释
       不应残留 */
    function check(val) {
      const re = /[a/b]+\\/\\*not-comment\\*\\//gi;
      const ratio = val / 2 / 4;
      const tpl = `url("https://${val}/img") /* keep inside template */ ${`${re.test("a/b")}`}`;
      return/*keep space*/val + ratio + tpl.length;
    }
    const x = 1
    const y = 2
    """
    out = minify_js(sample)
    assert "顶部中文注释" not in out
    assert "跨行块注释" not in out
    assert "https://chatwoot.1yo.cc/packs/js/sdk-v3.js" in out
    assert "/* keep me */ // keep me too" in out
    assert "/* keep inside template */" in out
    assert "/[a/b]+\\/\\*not-comment\\*\\//gi" in out
    assert "return val" in out

    node_bin = shutil.which("node")
    if node_bin:
        js_path = tmp_path / "sample.js"
        js_path.write_text(out, encoding="utf-8")
        proc = subprocess.run(
            [node_bin, "--check", str(js_path)],
            capture_output=True,
            text=True,
            check=False,
        )
        assert proc.returncode == 0, proc.stderr


def test_minify_css_preserves_calc_media_and_urls() -> None:
    # 验证 CSS 词法压缩保留 calc 加减空格、@media 条件空格、伪类后代空格及 data URL
    sample = """
    /* 这段中文注释必须清除 */
    @layer demo {
      .box {
        width: calc(100% - 20px + var(--pad));
        background: url("data:image/svg+xml,<svg>/*keep*/</svg>");
        margin: 10px/*sep*/20px;
      }
      div :hover { color: #fff; }
      @media (max-width: 720px) and (pointer: coarse) {
        .box { height: 34px; }
      }
    }
    """
    out = minify_css(sample)
    assert "这段中文注释" not in out
    assert "calc(100% - 20px + var(--pad))" in out
    assert 'url("data:image/svg+xml,<svg>/*keep*/</svg>")' in out
    assert "margin:10px 20px" in out
    assert "div :hover{" in out
    assert "@media (max-width:720px) and (pointer:coarse){" in out
    assert out.count("{") == out.count("}")


def test_minify_directory_on_copied_static_assets(tmp_path: Path) -> None:
    # 复制真实 static/ 目录到临时路径执行构建期压缩并全面校验语法、体积与零注释残留
    src_static = Path(__file__).parents[1] / "static"
    dst_static = tmp_path / "static"
    shutil.copytree(src_static, dst_static)

    altcha_before = (dst_static / "altcha.min.js").read_bytes()
    stats = minify_directory(dst_static)

    assert stats.processed_files >= 10
    assert stats.minified_bytes < stats.original_bytes
    saved_ratio = (stats.original_bytes - stats.minified_bytes) / stats.original_bytes
    assert saved_ratio >= 0.20, f"压缩体积降幅不足预期: {saved_ratio:.2%}"

    # 第三方 *.min.js 保持原样不修改
    assert (dst_static / "altcha.min.js").read_bytes() == altcha_before

    node_bin = shutil.which("node")
    if node_bin is None:
        pytest.fail("测试环境缺少 node 命令，无法执行 node --check 校验")

    # 逐一校验所有压缩后非 min JS 均可过 node --check，且不含块注释或源码注释行
    for js_file in sorted(dst_static.glob("*.js")):
        if js_file.name.endswith(".min.js"):
            continue
        check = subprocess.run([node_bin, "--check", str(js_file)], capture_output=True, text=True, check=False)
        assert check.returncode == 0, f"{js_file.name} 压缩后语法检查失败:\n{check.stderr}"
        content = js_file.read_text(encoding="utf-8")
        assert "/*" not in content or "/* keep" in content  # 确认注释已清干净
        for line in content.splitlines():
            assert not line.lstrip().startswith("//"), f"{js_file.name} 仍残存单行注释: {line[:80]}"

    # 验证关键业务字串与域名完好保留且中文开发注释已剥离
    app_js_min = (dst_static / "app.js").read_text(encoding="utf-8")
    holo_js_min = (dst_static / "holo-pack.js").read_text(encoding="utf-8")
    assert 'referrerPolicy:"same-origin"' in app_js_min
    assert "专属账号" in holo_js_min
    assert "全息直通卡包互动舞台" not in holo_js_min
    assert "1:1 复刻 holo.yashb.xyz" not in holo_js_min

    # 校验所有 CSS 文件花括号严格配平、注释清零且关键规则完好
    for css_file in sorted(dst_static.glob("*.css")):
        if css_file.name.endswith(".min.css"):
            continue
        css_text = css_file.read_text(encoding="utf-8")
        assert css_text.count("{") == css_text.count("}"), f"{css_file.name} 花括号不配平"
        assert "/*" not in css_text, f"{css_file.name} 仍残存 /* */ 注释"

    theme_min = (dst_static / "theme-jakub.css").read_text(encoding="utf-8")
    holo_css_min = (dst_static / "holo-pack.css").read_text(encoding="utf-8")
    assert "@layer jakub-theme" in theme_min
    assert "calc(" in holo_css_min
    assert "var(--" in holo_css_min

    # 校验 HTML 压缩去掉注释且内联 Chatwoot 脚本仍通过 node --check
    for html_file in sorted(dst_static.glob("*.html")):
        html_text = html_file.read_text(encoding="utf-8")
        assert "<!--" not in html_text
        for idx, match in enumerate(
            re.finditer(r"<script(?![^>]*\bsrc=)[^>]*>(.*?)</script>", html_text, flags=re.S | re.I)
        ):
            inline_js = match.group(1).strip()
            if inline_js:
                inline_file = tmp_path / f"{html_file.stem}_inline_{idx}.js"
                inline_file.write_text(inline_js, encoding="utf-8")
                proc = subprocess.run(
                    [node_bin, "--check", str(inline_file)],
                    capture_output=True,
                    text=True,
                    check=False,
                )
                assert proc.returncode == 0, f"{html_file.name} 内联脚本压缩异常: {proc.stderr}"


def test_minify_html_preserves_inline_scripts_and_strips_comments() -> None:
    html = """<!doctype html>
    <!-- 顶部说明注释 -->
    <html>
      <body>
        <script>
          // 初始化注释
          var a = "https://example.com";
        </script>
      </body>
    </html>"""
    out = minify_html(html)
    assert "顶部说明注释" not in out
    assert "初始化注释" not in out
    assert 'var a="https://example.com";' in out
