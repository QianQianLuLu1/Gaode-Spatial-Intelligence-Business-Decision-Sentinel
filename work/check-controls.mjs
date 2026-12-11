#!/usr/bin/env node
/* check-controls.mjs — 设置面板「无效可点控件」巡检 + 主链路 earth.* 零读写锁死。
 *
 * 背景：/legacy 旧页已于 2026-12-09 删除，earth.* / earth.amap_* 键随之从主链路消失；
 * SettingsDialog.vue 的三个 fieldset 全部是本页生效项，没有任何可禁用项。
 * 本脚本的作用不是「修」，而是把「已无无效可点控件」这一现状锁死，防止回归。
 *
 * 断言：
 *   (1) 主链路（app/src + serve.mjs）中 earth.* 读写命中数 = 0
 *   (2) SettingsDialog.vue 中带 disabled 的交互控件必须同时不可聚焦
 *       （有 aria-disabled 或 tabindex="-1"），否则算「禁用但仍可聚焦」
 *   (3) SettingsDialog.vue 中不得出现 legacy/归档/旧页 类 i18n 键（旧页已删除，出现即回归）
 *   (4) 语言 radio（name="locale"）恒为 2 个，且不得带 disabled
 *       （settings.spec.ts:24,28 用 setValue(true)，对 disabled input 是 no-op）
 *
 * 退出码：0 全部通过；1 任一断言失败或被检文件缺失。
 * 不读取 .env，不打印任何密钥值。
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SETTINGS = join(ROOT, 'app', 'src', 'components', 'SettingsDialog.vue');
const MAIN_CHAIN_DIRS = [join(ROOT, 'app', 'src')];
const MAIN_CHAIN_FILES = [join(ROOT, 'serve.mjs')];
const CODE_EXT = new Set(['.ts', '.vue', '.js', '.mjs']);

const INTERACTIVE = new Set([
  'input', 'button', 'select', 'textarea',
  'el-radio', 'el-radio-button', 'el-radio-group',
  'el-switch', 'el-select', 'el-input', 'el-button', 'el-checkbox',
]);

/* 旧页已删除：这些标记出现在设置面板即说明归档能力被重新挂回主链路。 */
const LEGACY_KEY_RE = /legacy|归档|archive|旧页/i;

/* earth.* 键名形态：earth.amap_* / earth.lang / earth.res / earth.style / earth.ma_profiles / earth.ge_layers_v2。
   只匹配小写字母或下划线开头，避免误伤 Earth. / earth（无点）等自然语言写法。 */
const EARTH_KEY_RE = /\bearth\.[a-z_]/;

const failures = [];

function label(file) {
  return relative(ROOT, file).split('\\').join('/');
}

function lineOf(text, index) {
  let line = 1;
  for (let i = 0; i < index; i++) if (text[i] === '\n') line++;
  return line;
}

function walk(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules') continue;
      out.push(...walk(full));
    } else if (CODE_EXT.has(extname(entry.name))) {
      out.push(full);
    }
  }
  return out;
}

function extractTemplate(src) {
  const start = src.indexOf('<template>');
  const end = src.lastIndexOf('</template>');
  if (start < 0 || end < 0 || end <= start) return null;
  return { text: src.slice(start + '<template>'.length, end), offset: start + '<template>'.length };
}

/* 逐标签扫描，属性值内的 > 不结束标签（:disabled="a > b" 这类表达式要能正确解析）。
   index 记模板内偏移，调用方用 src 换算绝对行号。 */
function findInteractiveTags(template) {
  const tags = [];
  for (let i = 0; i < template.length; i++) {
    if (template[i] !== '<') continue;
    const head = /^<([a-zA-Z][\w-]*)/.exec(template.slice(i, i + 40));
    if (!head) continue;
    const name = head[1];
    if (!INTERACTIVE.has(name)) continue;
    let j = i + head[0].length;
    let quote = null;
    while (j < template.length) {
      const ch = template[j];
      if (quote) {
        if (ch === quote) quote = null;
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === '>') {
        break;
      }
      j++;
    }
    tags.push({ name, attrs: template.slice(i + head[0].length, j), index: i });
    i = j;
  }
  return tags;
}

/* aria-disabled / :disabled 都要识别；(?<![\w-]) 排除 aria-disabled 与 data-disabled。 */
function hasDisabled(attrs) {
  return /(?<![\w-]):?disabled\b/.test(attrs);
}

function isInert(attrs) {
  return /\baria-disabled\b/.test(attrs) || /\btabindex\s*=\s*["']?-1["']?/.test(attrs);
}

/* ── 断言 (1)：主链路 earth.* 零读写 ───────────────────────────── */
const mainChain = [];
for (const dir of MAIN_CHAIN_DIRS) {
  if (!existsSync(dir)) {
    failures.push(`主链路目录不存在：${label(dir)}`);
  } else {
    mainChain.push(...walk(dir));
  }
}
for (const file of MAIN_CHAIN_FILES) {
  if (!existsSync(file)) failures.push(`主链路文件不存在：${label(file)}`);
  else mainChain.push(file);
}

let earthHits = 0;
for (const file of mainChain) {
  const text = readFileSync(file, 'utf8');
  const lines = text.split('\n');
  lines.forEach((lineText, idx) => {
    if (EARTH_KEY_RE.test(lineText)) {
      earthHits++;
      failures.push(`earth.* 读写残留：${label(file)}:${idx + 1} → ${lineText.trim().slice(0, 120)}`);
    }
  });
}

/* ── 断言 (2)(3)(4)：设置面板 ─────────────────────────────────── */
let enabledCount = 0;
let disabledCount = 0;
let localeRadioCount = 0;

if (!existsSync(SETTINGS)) {
  failures.push(`缺少被检文件：${label(SETTINGS)}`);
} else {
  const src = readFileSync(SETTINGS, 'utf8');
  const tpl = extractTemplate(src);
  if (!tpl) {
    failures.push(`${label(SETTINGS)} 未找到 <template> 块`);
  } else {
    const tags = findInteractiveTags(tpl.text);

    for (const tag of tags) {
      const where = `${label(SETTINGS)}:${lineOf(src, tpl.offset + tag.index)} <${tag.name}>`;
      const disabled = hasDisabled(tag.attrs);

      if (disabled) {
        disabledCount++;
        if (!isInert(tag.attrs)) {
          failures.push(`禁用但仍可聚焦（缺 aria-disabled 与 tabindex="-1"）：${where}`);
        }
      } else {
        enabledCount++;
      }

      if (tag.name === 'input' && /\bname\s*=\s*["']locale["']/.test(tag.attrs)) {
        localeRadioCount++;
        if (disabled) {
          failures.push(`语言 radio 不得带 disabled（会破坏 settings.spec.ts 的 setValue 断言）：${where}`);
        }
      }
    }

    const keys = [...src.matchAll(/\bt\(\s*['"]([^'"]+)['"]/g)].map((m) => m[1]);
    for (const key of keys) {
      if (LEGACY_KEY_RE.test(key)) {
        failures.push(`设置面板出现 legacy/归档类 i18n 键（旧页已删除）：${label(SETTINGS)} → t('${key}')`);
      }
    }
  }

  if (localeRadioCount !== 2) {
    failures.push(`语言 radio 数量应为 2，实测 ${localeRadioCount}（settings.spec.ts 断言恰好 2 个）`);
  }
}

/* ── 汇总 ─────────────────────────────────────────────────────── */
if (failures.length) {
  console.error(`[controls] ${failures.length} 项未通过：`);
  for (const item of failures) console.error('  - ' + item);
  process.exit(1);
}

console.log(
  `[controls] 通过：earth.* 命中 0/${mainChain.length} 文件；` +
    `设置面板可点控件 ${enabledCount} 个、已禁用 ${disabledCount} 个（全部不可聚焦）；` +
    `语言 radio ${localeRadioCount} 个且无 disabled；无 legacy/归档类 i18n 键`,
);
