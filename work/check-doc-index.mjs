#!/usr/bin/env node
/* check-doc-index.mjs — 只校验 docs/文档索引.md 的相对链接目标是否存在。
 * 不遍历全部 Markdown，避免把历史文档里的有意外链/命令示例误判为断链。
 * 跳过 http(s)、mailto、纯锚点与反引号内路径；相对路径按 docs/ 解析。
 * 退出码：0 全部存在；1 存在缺失目标或索引文件缺失。
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const INDEX = join(ROOT, 'docs', '文档索引.md');
const LINK_RE = /\[[^\]]+\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;

if (!existsSync(INDEX)) {
  console.error('[doc-index] 缺少 docs/文档索引.md');
  process.exit(1);
}

const text = readFileSync(INDEX, 'utf8');
const missing = [];
const checked = new Set();

for (const match of text.matchAll(LINK_RE)) {
  const raw = match[1].trim();
  if (!raw || raw.startsWith('#') || /^(https?:|mailto:)/i.test(raw)) continue;
  const target = raw.split('#')[0];
  if (!target || target.includes('`')) continue;
  const absolute = isAbsolute(target) ? target : resolve(ROOT, 'docs', target);
  const label = relative(ROOT, absolute).split('\\').join('/');
  if (checked.has(label)) continue;
  checked.add(label);
  if (!existsSync(absolute)) missing.push(`${label}（来自 ${raw}）`);
}

if (missing.length) {
  console.error(`[doc-index] ${missing.length} 条链接目标不存在：`);
  for (const item of missing) console.error('  - ' + item);
  process.exit(1);
}

console.log(`[doc-index] 通过：${checked.size} 条相对链接全部存在`);
