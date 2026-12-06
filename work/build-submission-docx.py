#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""按 submission/作品方案文档.md 重建同名 .docx，并可与已提交 docx 做文本比对。

依赖：python-docx==1.2.0（`python -m pip install python-docx==1.2.0`）。

用法：
  python work/build-submission-docx.py --check                 # 只比对，不写盘
  python work/build-submission-docx.py --out=<path>            # 写出新 docx

设计要点（踩过的坑）：
- 以已提交 docx 为模板，保留 styles.xml 与 sectPr（页面尺寸/页边距/页眉页脚都挂在 sectPr 上），
  清空正文时绝不能连 sectPr 一起删。
- python-docx 不会自动写 w:eastAsia；不显式设置会回落到主题字体，中文字形会变。
- 表格列宽按 EMU 等分手写，不用自动布局，避免 Word 重排后列宽漂移。
- md 当前没有 ** 加粗标记，脚本不解析行内加粗；只剥离 `code` 反引号。

退出码：0 一致/成功；1 文本不一致；2 参数或文件错误。
"""

import argparse
import re
import sys
from pathlib import Path

import docx
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml.ns import qn
from docx.shared import Emu, Pt
from docx.table import Table
from docx.text.paragraph import Paragraph

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_MD = ROOT / 'submission' / '作品方案文档.md'
DEFAULT_TEMPLATE = ROOT / 'submission' / '作品方案文档.docx'

EA_BODY = '宋体'
EA_HEAD = '黑体'
LATIN = 'Times New Roman'
TEXT_WIDTH = 5760720  # 模板 sectPr 的正文宽度（EMU），由 page_width - 左右页边距得到

BODY_SIZE = Pt(12)
H1_SIZE = Pt(16)
H2_SIZE = Pt(14)
BULLET_SIZE = Pt(11)
CELL_SIZE = Pt(9.5)

WS = re.compile(r'\s+')


def norm(text: str) -> str:
    """比对用归一化：去反引号、折叠空白。"""
    return WS.sub(' ', text.replace('`', '')).strip()


def clean(text: str) -> str:
    """写出用文本：剥离 md 行内 code 的反引号（docx 里不显示反引号）。"""
    return text.replace('`', '').strip()


def parse_md(path: Path):
    """把 md 拆成有序块：(kind, payload)。kind ∈ title/h1/h2/para/bullet/table。"""
    lines = path.read_text(encoding='utf-8').splitlines()
    blocks, i = [], 0
    while i < len(lines):
        line = lines[i].rstrip()
        stripped = line.strip()
        if not stripped:
            i += 1
            continue
        if stripped.startswith('|'):
            rows = []
            while i < len(lines) and lines[i].strip().startswith('|'):
                cells = [clean(c) for c in lines[i].strip().strip('|').split('|')]
                if not all(re.fullmatch(r':?-{2,}:?', c) for c in cells):
                    rows.append(cells)
                i += 1
            if not rows:
                raise ValueError('表格块为空')
            width = len(rows[0])
            if any(len(r) != width for r in rows):
                raise ValueError(f'表格列数不一致：期望 {width}')
            blocks.append(('table', rows))
            continue
        if stripped.startswith('### '):
            blocks.append(('h2', clean(stripped[4:])))
        elif stripped.startswith('## '):
            blocks.append(('h1', clean(stripped[3:])))
        elif stripped.startswith('# '):
            blocks.append(('title', clean(stripped[2:])))
        elif stripped.startswith('- '):
            blocks.append(('bullet', clean(stripped[2:])))
        else:
            blocks.append(('para', clean(stripped)))
        i += 1
    if not blocks or blocks[0][0] != 'title':
        raise ValueError('md 首个块必须是标题（# 开头）')
    return blocks


def read_docx_blocks(path: Path):
    """按文档序抽取 docx 的段落/表格文本块，用于比对。"""
    d = docx.Document(str(path))
    body, blocks = d.element.body, []
    for child in body.iterchildren():
        if child.tag == qn('w:p'):
            p = Paragraph(child, d)
            text = norm(p.text)
            if not text:
                continue
            style = p.style.name if p.style is not None else 'Normal'
            kind = 'h1' if style == 'Heading 1' else 'h2' if style == 'Heading 2' else \
                'bullet' if style == 'List Bullet' else 'para'
            if not blocks and kind == 'para':
                kind = 'title'
            blocks.append((kind, text))
        elif child.tag == qn('w:tbl'):
            tb = Table(child, d)
            blocks.append(('table', [[norm(c.text) for c in row.cells] for row in tb.rows]))
    return blocks


def compare(md_blocks, docx_blocks) -> int:
    bad = 0
    # 第 1 块标题在 docx 里是 Normal 样式，read_docx_blocks 已按首块特判为 title。
    for idx in range(max(len(md_blocks), len(docx_blocks))):
        a = md_blocks[idx] if idx < len(md_blocks) else None
        b = docx_blocks[idx] if idx < len(docx_blocks) else None
        if a is None or b is None:
            print(f'[diff] #{idx}: md={"<缺>" if a is None else a[0]} docx={"<缺>" if b is None else b[0]}')
            bad += 1
            continue
        same_kind = a[0] == b[0]
        if a[0] == 'table':
            same = same_kind and len(a[1]) == len(b[1]) and all(
                len(ra) == len(rb) and all(norm(x) == norm(y) for x, y in zip(ra, rb))
                for ra, rb in zip(a[1], b[1]))
        else:
            same = same_kind and norm(a[1]) == b[1]
        if not same:
            bad += 1
            left = a[1] if a[0] != 'table' else f'{len(a[1])} 行'
            right = b[1] if b[0] != 'table' else f'{len(b[1])} 行'
            print(f'[diff] #{idx} ({a[0]} vs {b[0]})')
            print(f'   md  : {left[:90]}')
            print(f'   docx: {right[:90]}')
    print(f'[docx-check] 块数 md={len(md_blocks)} docx={len(docx_blocks)}；差异 {bad} 处')
    return 1 if bad else 0


def _style_run(run, size, bold, ea):
    run.font.name = LATIN
    run.font.size = size
    run.bold = bold
    run._element.get_or_add_rPr()
    rfonts = run._element.rPr.get_or_add_rFonts()
    rfonts.set(qn('w:eastAsia'), ea)


def _add_text_paragraph(doc, text, *, style=None, size=BODY_SIZE, bold=False, ea=EA_BODY,
                        align=None, space_before=None, space_after=None, line_spacing=None,
                        first_line_indent=None):
    p = doc.add_paragraph(style=style)
    pf = p.paragraph_format
    if align is not None:
        p.alignment = align
    pf.space_before = space_before
    pf.space_after = space_after
    pf.line_spacing = line_spacing
    pf.first_line_indent = first_line_indent
    run = p.add_run(text)
    _style_run(run, size, bold, ea)
    return p


def _clear_body(doc, keep_paragraphs: int):
    """清空正文，只保留前 keep_paragraphs 个段落与 sectPr。"""
    body = doc.element.body
    removed = 0
    seen_paras = 0
    for child in list(body.iterchildren()):
        if child.tag == qn('w:sectPr'):
            continue
        if child.tag == qn('w:p'):
            seen_paras += 1
            if seen_paras <= keep_paragraphs:
                continue
        body.remove(child)
        removed += 1
    return removed


def _set_paragraph_text(p, text):
    """保留首段首个 run 的格式，替换文本并删除多余 run。"""
    runs = p.runs
    if not runs:
        run = p.add_run(text)
        _style_run(run, BODY_SIZE, False, EA_BODY)
        return
    runs[0].text = text
    for r in runs[1:]:
        r._element.getparent().remove(r._element)


def _add_table(doc, rows):
    table = doc.add_table(rows=len(rows), cols=len(rows[0]))
    table.style = 'Table Grid'
    table.autofit = True
    width = Emu(TEXT_WIDTH // len(rows[0]))
    for col in table.columns:
        col.width = width
    for r_idx, row in enumerate(rows):
        for c_idx, value in enumerate(row):
            cell = table.cell(r_idx, c_idx)
            cell.width = width
            p = cell.paragraphs[0]
            p.paragraph_format.space_after = Pt(0)
            run = p.add_run(value)
            _style_run(run, CELL_SIZE, r_idx == 0, EA_BODY)


def build(md_path: Path, template: Path, out: Path):
    blocks = parse_md(md_path)
    header = [blocks[0]]
    for kind, text in blocks[1:]:
        if kind in ('h1', 'h2'):
            break
        header.append((kind, text))
    body_blocks = blocks[len(header):]

    doc = docx.Document(str(template))
    existing = doc.paragraphs
    reuse = len(existing) >= len(header)
    _clear_body(doc, keep_paragraphs=len(header) if reuse else 0)

    if reuse:
        for p, (_, text) in zip(existing[:len(header)], header):
            _set_paragraph_text(p, text)
    else:
        _add_text_paragraph(doc, header[0][1], size=Pt(18), bold=True, ea=EA_HEAD,
                            align=WD_ALIGN_PARAGRAPH.CENTER, space_after=Pt(12))
        for _, text in header[1:]:
            _add_text_paragraph(doc, text, size=Pt(10.5), align=WD_ALIGN_PARAGRAPH.CENTER,
                                space_after=Pt(6))

    for kind, payload in body_blocks:
        if kind == 'h1':
            _add_text_paragraph(doc, payload, style='Heading 1', size=H1_SIZE, bold=True,
                                ea=EA_HEAD, space_before=Pt(14), space_after=Pt(6))
        elif kind == 'h2':
            _add_text_paragraph(doc, payload, style='Heading 2', size=H2_SIZE, bold=True,
                                ea=EA_HEAD, space_before=Pt(10), space_after=Pt(6))
        elif kind == 'bullet':
            _add_text_paragraph(doc, payload, style='List Bullet', size=BULLET_SIZE,
                                space_after=Pt(2), line_spacing=1.5)
        elif kind == 'table':
            _add_table(doc, payload)
        elif kind == 'para':
            _add_text_paragraph(doc, payload, space_after=Pt(6), line_spacing=1.5,
                                first_line_indent=Pt(24))
        else:
            raise ValueError(f'未知块类型：{kind}')

    out.parent.mkdir(parents=True, exist_ok=True)
    # 先写临时文件再改名，避免半成品覆盖；Windows 下不能用 mkstemp 的打开句柄再保存。
    tmp = out.with_name(out.stem + '.tmp.docx')
    tmp.unlink(missing_ok=True)
    doc.save(str(tmp))
    tmp.replace(out)
    return out


def main(argv):
    ap = argparse.ArgumentParser(description='按 md 重建作品方案 docx；--check 只比对不写盘')
    ap.add_argument('--check', action='store_true', help='只比对已提交 docx 与 md 文本')
    ap.add_argument('--out', type=str, help='输出 docx 路径')
    ap.add_argument('--template', type=str, default=str(DEFAULT_TEMPLATE), help='样式模板 docx')
    ap.add_argument('--md', type=str, default=str(DEFAULT_MD), help='内容源 md')
    args = ap.parse_args(argv)

    if args.check and args.out:
        print('[build-docx] --check 与 --out 不能同时使用', file=sys.stderr)
        return 2
    if not args.check and not args.out:
        print('[build-docx] 必须指定 --check 或 --out=<path>', file=sys.stderr)
        return 2

    md_path, template = Path(args.md), Path(args.template)
    for label, path in (('md', md_path), ('template', template)):
        if not path.is_file():
            print(f'[build-docx] {label} 不存在：{path}', file=sys.stderr)
            return 2

    try:
        if args.check:
            if template.suffix.lower() != '.docx':
                print('[build-docx] --template 必须是 .docx', file=sys.stderr)
                return 2
            return compare(parse_md(md_path), read_docx_blocks(template))
        out = Path(args.out)
        if out.suffix.lower() != '.docx':
            print('[build-docx] --out 必须是 .docx', file=sys.stderr)
            return 2
        build(md_path, template, out)
        print(f'[build-docx] 已生成：{out}')
        return 0
    except (ValueError, OSError) as exc:
        print(f'[build-docx] {exc}', file=sys.stderr)
        return 2


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
