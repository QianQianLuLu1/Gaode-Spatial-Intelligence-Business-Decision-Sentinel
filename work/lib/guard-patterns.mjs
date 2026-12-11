/* work/lib/guard-patterns.mjs —— 归档能力禁用清单的机器判据（单一真源）。
 *
 * 背景：/legacy 旧页已于 2026-12-09 删除（提交 269005b），它携带的 earth.* 设置键、
 * GLCustomLayer 共享上下文等能力随之从主链路消失。S0 要把「不得回归」锁死成静态断言。
 *
 * 为什么抽公共模块：work/check-controls.mjs 与 work/check-build.mjs 都要判 earth.*。
 * 两处各写一份正则必然漂移——判据一旦分叉，守卫就会在某一处失效而无人察觉。
 * 口径变更只改这里一处，两个脚本同步生效。
 *
 * 本模块只导出判据与扫描工具，不读 .env，不打印任何密钥值。
 */
import { readdirSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';

/** 主链路源码扩展名：这两个脚本的扫描范围一致，避免各写一份。 */
export const CODE_EXT = new Set(['.ts', '.vue', '.js', '.mjs']);

/**
 * earth.* 键名形态：earth.amap_* / earth.lang / earth.res / earth.style /
 * earth.ma_profiles / earth.ge_layers_v2。
 *
 * 只匹配小写字母或下划线开头，避免误伤 `Earth.`（大写类名）与自然语言里的
 * 「earth」（无点）写法。带 `g` 标志的副本由调用方自行构造，本常量供 test() 用。
 */
export const EARTH_KEY_SOURCE = '\\bearth\\.[a-z_]';

/**
 * GLCustomLayer 标识：旧页用它共享 WebGL 上下文，是「自管 GL 上下文 + 降级链」
 * 那套心智的载体。它一旦回到主链路，就意味着有人在重建多引擎视图互斥。
 *
 * 精确匹配标识符，不带 `g`，供 test() 逐行判定。
 */
export const GL_CUSTOM_LAYER_SOURCE = '\\bGLCustomLayer\\b';

/** 编译成可 test() 的正则（无 g 标志，lastIndex 不推进，可安全复用）。 */
export function earthKeyRe() {
  return new RegExp(EARTH_KEY_SOURCE);
}

export function glCustomLayerRe() {
  return new RegExp(GL_CUSTOM_LAYER_SOURCE);
}

/** 递归收集源码文件，跳过 node_modules。 */
export function walkSource(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules') continue;
      out.push(...walkSource(full));
    } else if (CODE_EXT.has(extname(entry.name))) {
      out.push(full);
    }
  }
  return out;
}

/**
 * 逐行扫描一批文件的禁用标识。
 *
 * 返回命中列表，每项 `{ file, line, text }`：`file` 是调用方传入的展示名
 * （通常用 label() 换算成仓库相对路径），`line` 从 1 起，`text` 已截断到 120 字符
 * ——与 check-controls.mjs 原有的报错格式保持一致，便于人工定位。
 *
 * 不抛错：单个文件读取失败时跳过，避免一个无关的 IO 问题让整条 validate 链红掉。
 */
export function scanForbidden(files, label, { skip = () => false } = {}) {
  const earth = earthKeyRe();
  const gl = glCustomLayerRe();
  const hits = [];
  for (const file of files) {
    let text;
    try {
      text = readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    text.split('\n').forEach((lineText, index) => {
      /* 跳过调用方声明的豁免行（例如脚本自身定义判据的那一行）。 */
      if (skip(lineText, file)) return;
      const trimmed = lineText.trim().slice(0, 120);
      if (earth.test(lineText)) {
        hits.push({ rule: 'earth.*', file: label(file), line: index + 1, text: trimmed });
      }
      if (gl.test(lineText)) {
        hits.push({ rule: 'GLCustomLayer', file: label(file), line: index + 1, text: trimmed });
      }
    });
  }
  return hits;
}
