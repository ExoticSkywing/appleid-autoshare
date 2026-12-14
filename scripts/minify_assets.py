from __future__ import annotations

import argparse
import os
from dataclasses import dataclass
from pathlib import Path

# 可后接正则表达式字面量的 JS 关键字集合
_JS_REGEX_KEYWORDS = frozenset(
    {
        "return",
        "throw",
        "case",
        "delete",
        "void",
        "typeof",
        "in",
        "instanceof",
        "new",
        "else",
        "do",
        "yield",
        "await",
        "of",
    }
)


def _is_js_ident_start(ch: str) -> bool:
    return ch.isalpha() or ch in {"_", "$"}


def _is_js_ident_part(ch: str) -> bool:
    return ch.isalnum() or ch in {"_", "$"}


def _is_word_boundary_char(ch: str) -> bool:
    return ch.isalnum() or ch in {"_", "$"}


def _needs_js_separator(left: str, right: str) -> bool:
    """判断两个相邻非空白字符失去注释或空白后是否会产生词法粘连。"""
    if not left or not right:
        return False
    if _is_word_boundary_char(left) and _is_word_boundary_char(right):
        return True
    if left == right and left in {"+", "-"}:
        return True
    if left == "/" and right in {"/", "*"}:
        return True
    return False


def _strip_js_comments(source: str) -> str:
    """基于完整词法状态机剥离 JS 注释，严格保护字符串、嵌套模板字符串与正则字面量。"""
    n = len(source)
    i = 0
    out: list[str] = []
    # 状态堆栈支持模板字符串内部任意层级的 ${...} 嵌套
    template_brace_stack: list[int] = []
    brace_depth = 0
    regex_allowed = True

    def read_template_text() -> None:
        nonlocal i, brace_depth, regex_allowed
        while i < n:
            ch = source[i]
            if ch == "\\":
                out.append(source[i : i + 2])
                i += 2
                continue
            if ch == "`":
                out.append("`")
                i += 1
                regex_allowed = False
                return
            if ch == "$" and i + 1 < n and source[i + 1] == "{":
                out.append("${")
                i += 2
                template_brace_stack.append(brace_depth)
                brace_depth = 0
                regex_allowed = True
                return
            out.append(ch)
            i += 1

    while i < n:
        ch = source[i]

        # 空白字符保留原样（由下一阶段按 token 安全折叠）
        if ch in {" ", "\t", "\r", "\n"}:
            out.append(ch)
            i += 1
            continue

        # 单/双引号字符串字面量
        if ch in {"'", '"'}:
            quote = ch
            out.append(ch)
            i += 1
            while i < n:
                c = source[i]
                if c == "\\":
                    out.append(source[i : i + 2])
                    i += 2
                    continue
                out.append(c)
                i += 1
                if c == quote:
                    break
            regex_allowed = False
            continue

        # 模板字符串入口
        if ch == "`":
            out.append("`")
            i += 1
            read_template_text()
            continue

        # 注释或正则或除法判断
        if ch == "/":
            nxt = source[i + 1] if i + 1 < n else ""
            if nxt == "/":
                # 单行注释：跳过至换行符前，保留换行维持 ASI 语义安全
                i += 2
                while i < n and source[i] != "\n":
                    i += 1
                continue
            if nxt == "*":
                # 块注释：跨行补换行，同行必要时补单空格防 token 粘连
                i += 2
                has_newline = False
                while i < n:
                    if source[i] == "*" and i + 1 < n and source[i + 1] == "/":
                        i += 2
                        break
                    if source[i] == "\n":
                        has_newline = True
                    i += 1
                prev_ch = out[-1][-1] if out and out[-1] else ""
                next_ch = source[i] if i < n else ""
                if has_newline:
                    out.append("\n")
                elif _needs_js_separator(prev_ch, next_ch):
                    out.append(" ")
                continue
            if regex_allowed:
                # 正则表达式字面量（精确处理字符集 [...] 与反斜杠转义）
                out.append("/")
                i += 1
                in_class = False
                while i < n:
                    c = source[i]
                    if c == "\\":
                        out.append(source[i : i + 2])
                        i += 2
                        continue
                    if c == "[":
                        in_class = True
                    elif c == "]" and in_class:
                        in_class = False
                    elif c == "/" and not in_class:
                        out.append("/")
                        i += 1
                        while i < n and source[i].isalpha():
                            out.append(source[i])
                            i += 1
                        break
                    elif c == "\n":
                        break
                    out.append(c)
                    i += 1
                regex_allowed = False
                continue
            # 除法或 /=
            if nxt == "=":
                out.append("/=")
                i += 2
            else:
                out.append("/")
                i += 1
            regex_allowed = True
            continue

        # 标识符 / 关键字
        if _is_js_ident_start(ch):
            start = i
            i += 1
            while i < n and _is_js_ident_part(source[i]):
                i += 1
            word = source[start:i]
            out.append(word)
            regex_allowed = word in _JS_REGEX_KEYWORDS
            continue

        # 数字字面量
        if ch.isdigit() or (ch == "." and i + 1 < n and source[i + 1].isdigit()):
            start = i
            i += 1
            while i < n and (source[i].isalnum() or source[i] in {".", "_"}):
                if source[i] in {"e", "E"} and i + 1 < n and source[i + 1] in {"+", "-"}:
                    i += 2
                    continue
                i += 1
            out.append(source[start:i])
            regex_allowed = False
            continue

        # 自增/自减双字符运算符后接 / 为除法
        if source[i : i + 2] in {"++", "--"}:
            out.append(source[i : i + 2])
            i += 2
            regex_allowed = False
            continue

        # 模板内 ${...} 闭合检查
        if ch == "{":
            brace_depth += 1
            out.append(ch)
            i += 1
            regex_allowed = True
            continue

        if ch == "}":
            if template_brace_stack and brace_depth == 0:
                brace_depth = template_brace_stack.pop()
                out.append("}")
                i += 1
                read_template_text()
                continue
            if brace_depth > 0:
                brace_depth -= 1
            out.append("}")
            i += 1
            regex_allowed = True
            continue

        out.append(ch)
        i += 1
        regex_allowed = ch not in {")", "]"}

    return "".join(out)


def _compact_js_code_segment(segment: str) -> str:
    """在保护所有字面量的前提下安全压缩纯代码片段中的冗余水平空白与空行。"""
    lines: list[str] = []
    for raw_line in segment.replace("\r\n", "\n").replace("\r", "\n").split("\n"):
        stripped = raw_line.strip()
        if not stripped:
            continue
        compact_chars: list[str] = []
        pending_space = False
        for ch in stripped:
            if ch in {" ", "\t"}:
                if compact_chars:
                    pending_space = True
                continue
            if pending_space:
                left = compact_chars[-1]
                # 仅在确实会引发词法粘连或二义性（如 +/+、-/-、标识符间、数字与点、关键字与括号/符号）时保留单空格
                if (
                    _needs_js_separator(left, ch)
                    or (left in {"=", ":"} and ch == "/")
                    or (left in {",", ";", "(", "[", "{", "=", ":", "?", "&", "|", "!", "<", ">", "*"} and ch in {"+", "-"})
                    or (left in {"+", "-"} and ch in {"(", "["})
                ):
                    compact_chars.append(" ")
                pending_space = False
            compact_chars.append(ch)
        compact_line = "".join(compact_chars)
        if lines and lines[-1].endswith((";", "{", ",")):
            lines[-1] += compact_line
        else:
            lines.append(compact_line)
    return "\n".join(lines)


def minify_js(source: str) -> str:
    """对 JS 源码执行词法级去注释与安全空白压缩（保留换行符以杜绝 ASI 语法风险）。"""
    stripped = _strip_js_comments(source)
    # 再次按词法切分出“纯代码段”与“字面量段”，确保字符串/模板/正则内部 0 篡改
    n = len(stripped)
    i = 0
    out: list[str] = []
    code_buf: list[str] = []
    template_brace_stack: list[int] = []
    brace_depth = 0
    regex_allowed = True

    def flush_code() -> None:
        if code_buf:
            out.append(_compact_js_code_segment("".join(code_buf)))
            code_buf.clear()

    def consume_template_text() -> None:
        nonlocal i, brace_depth, regex_allowed
        buf: list[str] = []
        while i < n:
            ch = stripped[i]
            if ch == "\\":
                buf.append(stripped[i : i + 2])
                i += 2
                continue
            if ch == "`":
                buf.append("`")
                i += 1
                regex_allowed = False
                out.append("".join(buf))
                return
            if ch == "$" and i + 1 < n and stripped[i + 1] == "{":
                buf.append("${")
                i += 2
                template_brace_stack.append(brace_depth)
                brace_depth = 0
                regex_allowed = True
                out.append("".join(buf))
                return
            buf.append(ch)
            i += 1
        out.append("".join(buf))

    while i < n:
        ch = stripped[i]

        if ch in {"'", '"'}:
            flush_code()
            quote = ch
            lit = [ch]
            i += 1
            while i < n:
                c = stripped[i]
                if c == "\\":
                    lit.append(stripped[i : i + 2])
                    i += 2
                    continue
                lit.append(c)
                i += 1
                if c == quote:
                    break
            out.append("".join(lit))
            regex_allowed = False
            continue

        if ch == "`":
            flush_code()
            out.append("`")
            i += 1
            consume_template_text()
            continue

        if ch == "/":
            if regex_allowed:
                flush_code()
                lit = ["/"]
                i += 1
                in_class = False
                while i < n:
                    c = stripped[i]
                    if c == "\\":
                        lit.append(stripped[i : i + 2])
                        i += 2
                        continue
                    if c == "[":
                        in_class = True
                    elif c == "]" and in_class:
                        in_class = False
                    elif c == "/" and not in_class:
                        lit.append("/")
                        i += 1
                        while i < n and stripped[i].isalpha():
                            lit.append(stripped[i])
                            i += 1
                        break
                    elif c == "\n":
                        break
                    lit.append(c)
                    i += 1
                out.append("".join(lit))
                regex_allowed = False
                continue
            if i + 1 < n and stripped[i + 1] == "=":
                code_buf.append("/=")
                i += 2
            else:
                code_buf.append("/")
                i += 1
            regex_allowed = True
            continue

        if _is_js_ident_start(ch):
            start = i
            i += 1
            while i < n and _is_js_ident_part(stripped[i]):
                i += 1
            word = stripped[start:i]
            code_buf.append(word)
            regex_allowed = word in _JS_REGEX_KEYWORDS
            continue

        if ch.isdigit() or (ch == "." and i + 1 < n and stripped[i + 1].isdigit()):
            start = i
            i += 1
            while i < n and (stripped[i].isalnum() or stripped[i] in {".", "_"}):
                if stripped[i] in {"e", "E"} and i + 1 < n and stripped[i + 1] in {"+", "-"}:
                    i += 2
                    continue
                i += 1
            code_buf.append(stripped[start:i])
            regex_allowed = False
            continue

        if stripped[i : i + 2] in {"++", "--"}:
            code_buf.append(stripped[i : i + 2])
            i += 2
            regex_allowed = False
            continue

        if ch == "{":
            brace_depth += 1
            code_buf.append(ch)
            i += 1
            regex_allowed = True
            continue

        if ch == "}":
            if template_brace_stack and brace_depth == 0:
                flush_code()
                brace_depth = template_brace_stack.pop()
                out.append("}")
                i += 1
                consume_template_text()
                continue
            if brace_depth > 0:
                brace_depth -= 1
            code_buf.append(ch)
            i += 1
            regex_allowed = True
            continue

        code_buf.append(ch)
        i += 1
        if ch not in {" ", "\t", "\r", "\n"}:
            regex_allowed = ch not in {")", "]"}

    flush_code()
    result = "".join(out)
    # 合并跨字面量衔接时可能产生的连续空行
    return "\n".join(line for line in result.split("\n") if line) + ("\n" if result.strip() else "")


def _compact_css_code_segment(segment: str, *, pending_space_before: bool = False) -> str:
    """安全压缩纯 CSS Token 段：保住 calc() 运算符与选择器空格，删除块与声明级冗余空白。"""
    chars: list[str] = []
    pending_space = pending_space_before
    n = len(segment)
    i = 0
    while i < n:
        ch = segment[i]
        if ch in {" ", "\t", "\r", "\n"}:
            if chars:
                pending_space = True
            i += 1
            continue

        if pending_space:
            left = chars[-1] if chars else ""
            # { } ; , 前不需空格；( 后与 ) 前不需空格；: 后不需空格（但保留 : 前面的后代伪类空格！）
            drop_before = ch in {"{", "}", ";", ",", ")"}
            drop_after = left in {"{", "}", ";", ",", "(", ":"}
            if not drop_before and not drop_after:
                chars.append(" ")
            pending_space = False

        if ch == "}" and chars and chars[-1] == ";":
            chars.pop()
        chars.append(ch)
        i += 1
    if pending_space and chars and chars[-1] not in {"{", "}", ";", ",", "(", ":"}:
        chars.append(" ")
    return "".join(chars)


def minify_css(source: str) -> str:
    """基于词法状态机剥离 CSS 注释并压缩空白，严格保护引号字符串与 url(...) 内容。"""
    n = len(source)
    i = 0
    tokens: list[tuple[bool, str]] = []  # (is_literal, content)
    code_buf: list[str] = []

    def flush_code() -> None:
        if code_buf:
            tokens.append((False, "".join(code_buf)))
            code_buf.clear()

    while i < n:
        ch = source[i]

        # 块注释
        if ch == "/" and i + 1 < n and source[i + 1] == "*":
            i += 2
            while i < n:
                if source[i] == "*" and i + 1 < n and source[i + 1] == "/":
                    i += 2
                    break
                i += 1
            # 防止注释两侧相邻值（如 1px/*c*/solid）粘连
            prev_ch = code_buf[-1] if code_buf else ""
            next_ch = source[i] if i < n else ""
            if prev_ch and prev_ch not in {" ", "\t", "\r", "\n", "{", "}", ";", ",", "(", ":"} and next_ch not in {" ", "\t", "\r", "\n", "{", "}", ";", ",", ")", ""}:
                code_buf.append(" ")
            continue

        # 字符串字面量
        if ch in {"'", '"'}:
            flush_code()
            quote = ch
            lit = [ch]
            i += 1
            while i < n:
                c = source[i]
                if c == "\\":
                    lit.append(source[i : i + 2])
                    i += 2
                    continue
                lit.append(c)
                i += 1
                if c == quote:
                    break
            tokens.append((True, "".join(lit)))
            continue

        # 不带引号或带引号的 url(...) 整体保护
        if source[i : i + 4].lower() == "url(" and (i == 0 or not source[i - 1].isalnum()):
            flush_code()
            lit = [source[i : i + 4]]
            i += 4
            in_q = ""
            while i < n:
                c = source[i]
                if in_q:
                    if c == "\\":
                        lit.append(source[i : i + 2])
                        i += 2
                        continue
                    lit.append(c)
                    i += 1
                    if c == in_q:
                        in_q = ""
                    continue
                if c in {"'", '"'}:
                    in_q = c
                    lit.append(c)
                    i += 1
                    continue
                lit.append(c)
                i += 1
                if c == ")":
                    break
            tokens.append((True, "".join(lit)))
            continue

        code_buf.append(ch)
        i += 1

    flush_code()

    out: list[str] = []
    for idx, (is_literal, content) in enumerate(tokens):
        if is_literal:
            out.append(content)
            continue
        prev_was_literal = idx > 0 and tokens[idx - 1][0]
        compacted = _compact_css_code_segment(content, pending_space_before=prev_was_literal and content[:1].isspace())
        if compacted == ";" and idx + 1 < len(tokens) and not tokens[idx + 1][0] and tokens[idx + 1][1].lstrip().startswith("}"):
            continue
        out.append(compacted)

    result = "".join(out).strip()
    return result + ("\n" if result else "")


def minify_html(source: str) -> str:
    """安全剥离 HTML 注释、压缩内联 script/style 与无意义缩进空行。"""
    n = len(source)
    i = 0
    out: list[str] = []

    while i < n:
        lower_slice = source[i : i + 10].lower()

        # HTML 注释（跳过 IE 条件注释）
        if source.startswith("<!--", i) and not source.startswith("<!--[if", i):
            end = source.find("-->", i + 4)
            if end == -1:
                break
            i = end + 3
            continue

        # 内联 script 与 style 块委托对应词法压缩器处理
        if lower_slice.startswith("<script") and (i + 7 == n or source[i + 7] in {" ", "\t", "\r", "\n", ">"}):
            tag_end = source.find(">", i)
            if tag_end != -1:
                close_idx = source.lower().find("</script>", tag_end + 1)
                if close_idx != -1:
                    out.append(source[i : tag_end + 1])
                    body = source[tag_end + 1 : close_idx]
                    out.append(minify_js(body).strip() if body.strip() else "")
                    out.append(source[close_idx : close_idx + 9])
                    i = close_idx + 9
                    continue

        if lower_slice.startswith("<style") and (i + 6 == n or source[i + 6] in {" ", "\t", "\r", "\n", ">"}):
            tag_end = source.find(">", i)
            if tag_end != -1:
                close_idx = source.lower().find("</style>", tag_end + 1)
                if close_idx != -1:
                    out.append(source[i : tag_end + 1])
                    body = source[tag_end + 1 : close_idx]
                    out.append(minify_css(body).strip() if body.strip() else "")
                    out.append(source[close_idx : close_idx + 8])
                    i = close_idx + 8
                    continue

        out.append(source[i])
        i += 1

    raw_html = "".join(out)
    # 清理纯行首尾缩进和空行，不破坏内联标签与普通内容文本
    cleaned_lines = [line.strip() for line in raw_html.replace("\r\n", "\n").splitlines() if line.strip()]
    return "\n".join(cleaned_lines) + ("\n" if cleaned_lines else "")


@dataclass(frozen=True)
class MinifyStats:
    processed_files: int
    original_bytes: int
    minified_bytes: int


def minify_directory(target_dir: Path) -> MinifyStats:
    """递归安全压缩目标静态目录中的 JS/CSS/HTML 文件，跳过已是 *.min.* 的产物。"""
    if not target_dir.is_dir():
        raise FileNotFoundError(f"Static directory not found: {target_dir}")

    processed = 0
    original_total = 0
    minified_total = 0

    for root, _dirs, files in os.walk(target_dir):
        root_path = Path(root)
        for name in sorted(files):
            file_path = root_path / name
            lower = name.lower()
            if lower.endswith((".min.js", ".min.css")):
                continue
            if lower.endswith(".js"):
                transform = minify_js
            elif lower.endswith(".css"):
                transform = minify_css
            elif lower.endswith((".html", ".htm")):
                transform = minify_html
            else:
                continue

            original_text = file_path.read_text(encoding="utf-8")
            minified_text = transform(original_text)
            file_path.write_text(minified_text, encoding="utf-8")

            processed += 1
            original_total += len(original_text.encode("utf-8"))
            minified_total += len(minified_text.encode("utf-8"))

    return MinifyStats(
        processed_files=processed,
        original_bytes=original_total,
        minified_bytes=minified_total,
    )


def main() -> int:
    parser = argparse.ArgumentParser(description="构建期零依赖静态资源词法压缩工具")
    parser.add_argument("static_dir", type=Path, help="待就地压缩的静态资源目录路径")
    args = parser.parse_args()

    stats = minify_directory(args.static_dir)
    saved = stats.original_bytes - stats.minified_bytes
    ratio = (saved / stats.original_bytes * 100.0) if stats.original_bytes else 0.0
    print(
        f"minified_files={stats.processed_files} "
        f"original_bytes={stats.original_bytes} "
        f"minified_bytes={stats.minified_bytes} "
        f"saved_percent={ratio:.1f}%"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
