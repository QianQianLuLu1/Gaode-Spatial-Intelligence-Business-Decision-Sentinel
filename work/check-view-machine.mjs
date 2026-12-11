#!/usr/bin/env node
/* check-view-machine.mjs — T-P0-09「互斥校验集中化」的反向守卫。
 *
 * 背景：3D / 上帝视角 / 主舞台三者的互斥合法性已收进 viewMachine 的 reducer
 * （camera/set 的 source 守卫 + dispatch 运行时白名单）。本脚本把
 * 「组件层不再持有互斥独立真源」这一现状锁死，防止回归。
 *
 * 口径（禁独立真源）：组件层不得用 ref / shallowRef / reactive / customRef / let
 * 持有相机、舞台、面板栈的互斥状态；允许从 useViewState() 派生的 computed、
 * 允许 props（值由宿主从机器派生）、允许模板内联表达式。
 *
 * 断言：
 *   R1  组件层 reactive/let 声明语句里不得出现互斥值域字面量
 *       （相机 '2d' | '3d' | 'god'；面板栈 'candidates' | 'report' | 'settings'）
 *   R1b 组件层不得声明互斥语义的标识符（camera / stage / god / viewMode / panelMode 等）
 *   R2  <script setup> 内不得拿相机值域字面量做 ===/!== 控制流判断
 *       （computed 派生除外——那是读取，不是判断）
 *   R3  dispatch({ type: 'camera/set' ... }) 必须带 source，否则 reducer 认不出写入来源
 *
 * 退出码：0 全部通过；1 任一断言失败、被检目录缺失或 selftest 不一致。
 * 不读取 .env，不打印任何密钥值。
 *
 * 已知限制：R1 按「声明所在行 + 后两行」取语句，跨三行以上的初始化式会漏判。
 * 漏判方向是放过而不是误报；新增互斥状态请写在一行内或用 selftest 复核。
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SCAN_DIR = join(ROOT, 'app', 'src');
const CODE_EXT = new Set(['.vue']);

const CAMERA_DOMAIN = /['"`](2d|3d|god)['"`]/;
const PANEL_DOMAIN = /['"`](candidates|report|settings)['"`]/;
/* R2 只看「直接读机器的 camera 字段再与值域比较」——这正是被删掉的那类组件层守卫。
   拿局部参数或派生 computed 与字面量比较不算互斥判断（next === '2d' 只是档位换算）。 */
const MACHINE_CAMERA_COMPARE =
  /(?:machine|ui|view|state|vm)\.value\.camera\s*(===|!==)\s*['"`](2d|3d|god)['"`]|['"`](2d|3d|god)['"`]\s*(===|!==)\s*(?:machine|ui|view|state|vm)\.value\.camera/;
const REACTIVE_INIT = /=\s*(ref|shallowRef|reactive|customRef)\s*[<(]/;
const DECL = /(?:^|[^\w.$])(const|let)\s+([A-Za-z_$][\w$]*)/;
const CAMERA_SET_DISPATCH = /dispatch\s*\(\s*\{[^}]*type\s*:\s*['"`]camera\/set['"`][^}]*\}/g;

/* 互斥语义标识符：这些名字一旦被独立声明成可写的基础值，就说明组件自己持有了第二真源。 */
const EXCLUSIVE_NAMES = new Set([
  'camera', 'cameraMode', 'cameraState',
  'stage', 'stageMode', 'stageState',
  'god', 'godMode', 'isGod', 'is3d', 'is2d',
  'viewMode', 'panelMode', 'activePanel',
]);

/* let 声明只在持有基础值时才算第二真源；持有类/组件/渲染器句柄的（THREE.PerspectiveCamera、
   InstanceType<...>）不是互斥状态，不误伤。 */
const PRIMITIVE_ANNOTATION = /:\s*(?:boolean|string|number|true|false|null|undefined)\s*(?:[;,)=]|$)/;
const LITERAL_UNION_ANNOTATION = /:\s*['"`][^'"`]*['"`](?:\s*\|\s*['"`][^'"`]*['"`])*\s*(?:[;,)=]|$)/;

/* R2 的放行条件：语句以 computed( 开头（派生读取，不是互斥判断）。 */
const COMPUTED_DECL = /(?:^|[^\w.$])const\s+[A-Za-z_$][\w$]*\s*(?::[^=]*)?=\s*computed\s*\(/;

const failures = [];

function label(file) {
  return relative(ROOT, file).split('\\').join('/');
}

function walk(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '__tests__') continue;
      out.push(...walk(full));
    } else if (CODE_EXT.has(extname(entry.name))) {
      out.push(full);
    }
  }
  return out;
}

/** 只取 <script setup> 块：模板内联表达式按口径放行，不参与扫描。 */
function extractScript(src) {
  const open = src.indexOf('<script');
  if (open < 0) return null;
  const tagEnd = src.indexOf('>', open);
  const close = src.indexOf('</script>', tagEnd);
  if (tagEnd < 0 || close < 0) return null;
  return { text: src.slice(tagEnd + 1, close), offset: tagEnd + 1 };
}

function lineOf(text, index) {
  let line = 1;
  for (let i = 0; i < index; i++) if (text[i] === '\n') line++;
  return line;
}

/** 从声明起点读到语句结束：深度 0 处遇到 `;` 或换行即止，跳过字符串字面量。 */
function statementAt(script, start) {
  let depth = 0;
  let quote = null;
  for (let i = start; i < script.length; i++) {
    const ch = script[i];
    if (quote) {
      if (ch === '\\') i++;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') quote = ch;
    else if (ch === '(' || ch === '[' || ch === '{') depth++;
    else if (ch === ')' || ch === ']' || ch === '}') depth--;
    else if (depth === 0 && (ch === ';' || ch === '\n')) return script.slice(start, i);
  }
  return script.slice(start);
}

/**
 * 对一段 <script setup> 源码跑 R1 / R1b / R2 / R3，返回命中列表。
 * 抽成纯函数是为了让 --selftest 用内存字符串走同一条规则，不写任何文件。
 * `lineOffset` = 源码里 <script> 之前已有的换行数，用于把脚本内行号换算成文件行号。
 */
function scanScript(script, fileLabel = '<memory>', lineOffset = 0) {
  const hits = [];
  const at = (index) => `${fileLabel}:${lineOffset + lineOf(script, index)}`;

  for (const match of script.matchAll(new RegExp(DECL.source, 'g'))) {
    const keyword = match[1];
    const name = match[2];
    /* 起点落在 const/let 上：DECL 的前缀会吃掉前一个换行，从那里取语句会得到空串。 */
    const start = match.index + match[0].indexOf(keyword);
    const statement = statementAt(script, start);
    const where = at(start);
    const firstLine = statement.split('\n')[0];
    const isReactive = REACTIVE_INIT.test(statement);

    /* R1 优先：值域字面量是更具体的证据，命中即不再报 R1b。 */
    if (isReactive || keyword === 'let') {
      if (CAMERA_DOMAIN.test(statement)) {
        hits.push({ rule: 'R1', where, text: firstLine, note: 'reactive/let 声明出现相机值域字面量' });
        continue;
      }
      if (PANEL_DOMAIN.test(statement)) {
        hits.push({ rule: 'R1', where, text: firstLine, note: 'reactive/let 声明出现面板栈值域字面量' });
        continue;
      }
    }

    if (EXCLUSIVE_NAMES.has(name)) {
      const holdsPrimitive =
        isReactive ||
        (keyword === 'let' &&
          (!/:/.test(statement) || PRIMITIVE_ANNOTATION.test(statement) || LITERAL_UNION_ANNOTATION.test(statement)));
      if (holdsPrimitive) {
        hits.push({ rule: 'R1b', where, text: firstLine, note: `声明互斥语义标识符 ${name}` });
      }
    }
  }

  let cursor = 0;
  for (const lineText of script.split('\n')) {
    const start = cursor;
    cursor += lineText.length + 1;
    if (!MACHINE_CAMERA_COMPARE.test(lineText)) continue;
    if (COMPUTED_DECL.test(lineText)) continue;
    hits.push({ rule: 'R2', where: at(start), text: lineText.trim(), note: '脚本层直接读机器 camera 做互斥判断' });
  }

  for (const match of script.matchAll(CAMERA_SET_DISPATCH)) {
    if (!/\bsource\s*:/.test(match[0])) {
      hits.push({
        rule: 'R3',
        where: at(match.index),
        text: match[0].replace(/\s+/g, ' '),
        note: 'camera/set 缺 source',
      });
    }
  }

  return hits;
}

/* ── --selftest：受控注入，验证规则真的能检出违规 ─────────────────── */
const SELFTEST = [
  { name: 'R1 相机值域 reactive', expect: 'R1', src: "const camera = ref<'2d' | '3d'>('2d')" },
  { name: 'R1 面板栈值域 reactive', expect: 'R1', src: "const panel = ref<'candidates' | 'report' | null>(null)" },
  { name: 'R1b 互斥语义布尔', expect: 'R1b', src: 'let godMode = false' },
  { name: 'R1b 互斥语义 reactive', expect: 'R1b', src: 'const isGod = ref(false)' },
  { name: 'R1 放行 computed 派生', expect: null, src: 'const cameraMode = computed(() => machine.value.camera)' },
  { name: 'R1 放行非互斥同名（工具条气泡）', expect: null, src: "const panel = ref<'view' | 'layers' | null>(null)" },
  { name: 'R1 放行组件实例句柄', expect: null, src: 'const globe = ref<InstanceType<typeof GlobeStage> | null>(null)' },
  { name: 'R1 放行计时器', expect: null, src: 'let cameraTimer: number | null = null' },
  { name: 'R1b 放行渲染器句柄', expect: null, src: 'let camera: THREE.PerspectiveCamera | null = null' },
  { name: 'R1b 放行局部常量', expect: null, src: 'const camera = cameraFor(id, accessBearing(candidate))' },
  { name: 'R2 脚本层读机器做互斥判断', expect: 'R2', src: "if (machine.value.camera === 'god') return" },
  { name: 'R2 放行 computed 内比较', expect: null, src: "const globeActive = computed(() => ui.value.camera === 'god')" },
  { name: 'R2 放行档位换算', expect: null, src: "const target = next === '2d' ? FLAT_PITCH : OBLIQUE_PITCH" },
  { name: 'R3 camera/set 缺 source', expect: 'R3', src: "dispatch({ type: 'camera/set', camera: 'god', reason })" },
  { name: 'R3 放行带 source', expect: null, src: "dispatch({ type: 'camera/set', camera: 'god', source: 'stage', reason })" },
];

function runSelftest() {
  const bad = [];
  for (const item of SELFTEST) {
    const rules = scanScript(item.src).map((hit) => hit.rule);
    const actual = rules[0] ?? null;
    if (actual !== item.expect) {
      bad.push(`${item.name}：期望 ${item.expect ?? '放行'}，实测 ${actual ?? '放行'}`);
    }
  }
  return bad;
}

/* ── 主流程 ─────────────────────────────────────────────────────── */
if (process.argv.includes('--selftest')) {
  const bad = runSelftest();
  if (bad.length) {
    console.error(`[view-machine] selftest ${bad.length} 项不一致：`);
    for (const item of bad) console.error('  - ' + item);
    process.exit(1);
  }
  console.log(`[view-machine] selftest ${SELFTEST.length}/${SELFTEST.length} 一致`);
  process.exit(0);
}

if (!existsSync(SCAN_DIR)) {
  console.error(`[view-machine] 被检目录不存在：${label(SCAN_DIR)}`);
  process.exit(1);
}

const files = walk(SCAN_DIR);
const counts = { R1: 0, R1b: 0, R2: 0, R3: 0 };

for (const file of files) {
  const src = readFileSync(file, 'utf8');
  const script = extractScript(src);
  if (!script) continue;
  const lineOffset = lineOf(src, script.offset) - 1;
  for (const hit of scanScript(script.text, label(file), lineOffset)) {
    counts[hit.rule]++;
    failures.push(`${hit.note}（${hit.rule}）：${hit.where} → ${hit.text.trim().slice(0, 120)}`);
  }
}

const selftestBad = runSelftest();

if (failures.length || selftestBad.length) {
  console.error(`[view-machine] ${failures.length + selftestBad.length} 项未通过：`);
  for (const item of failures) console.error('  - ' + item);
  for (const item of selftestBad) console.error(`  - selftest ${item}`);
  process.exit(1);
}

console.log(
  `[view-machine] 通过：扫描 ${files.length} 个 .vue；` +
    `R1 命中 ${counts.R1}；R1b 命中 ${counts.R1b}；R2 命中 ${counts.R2}；R3 命中 ${counts.R3}；` +
    `selftest ${SELFTEST.length}/${SELFTEST.length}`,
);
