#!/usr/bin/env node
/**
 * 设计系统守门：组件样式里不许写裸 hex、不许出现小于 12px 的字号。
 *
 * 只扫 <style> 块（不含 <script>）：PDF 导出里的 canvas backgroundColor 必须给真实色值，
 * 那是运行时取值，不属于样式口径。色值唯一定义处是 styles/tokens.css，脚本自身不豁免
 * 任何组件文件——白名单一旦开口，就会变成“新代码继续写 hex 的理由”。
 */
import { readFile, readdir } from 'node:fs/promises'
import path from 'node:path'

const ROOTS = ['app/src/components', 'app/src/views', 'app/src/demo']
const HEX = /#[0-9a-f]{3,8}\b/i
const SMALL_FONT = /font-size:\s*(\d+)px/i
const MIN_FONT_PX = 12

async function collectVue(dir) {
  const entries = await readdir(dir, { withFileTypes: true })
  const files = []
  for (const entry of entries) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) files.push(...(await collectVue(full)))
    else if (entry.name.endsWith('.vue')) files.push(full)
  }
  return files
}

function styleBlocks(source) {
  const blocks = []
  const pattern = /<style[^>]*>([\s\S]*?)<\/style>/g
  let match
  while ((match = pattern.exec(source)) !== null) blocks.push(match[1])
  return blocks
}

function lineOf(source, index) {
  return source.slice(0, index).split('\n').length
}

const failures = []
for (const root of ROOTS) {
  let files = []
  try {
    files = await collectVue(root)
  } catch {
    continue
  }
  for (const file of files) {
    const source = await readFile(file, 'utf8')
    for (const block of styleBlocks(source)) {
      const hex = HEX.exec(block)
      if (hex) failures.push(`${file}:${lineOf(source, source.indexOf(block) + hex.index)} 裸色值 ${hex[0]}（改用 var(--color-*)）`)
      const fontPattern = new RegExp(SMALL_FONT.source, 'gi')
      let font
      while ((font = fontPattern.exec(block)) !== null) {
        const size = Number(font[1])
        if (size < MIN_FONT_PX) {
          failures.push(
            `${file}:${lineOf(source, source.indexOf(block) + font.index)} 字号 ${size}px 低于 ${MIN_FONT_PX}px（改用 --text-meta）`,
          )
        }
      }
    }
  }
}

if (failures.length > 0) {
  console.error(`check:design 失败 ${failures.length} 项：`)
  for (const failure of failures) console.error(`  - ${failure}`)
  process.exit(1)
}

console.log('check:design OK：组件样式无裸 hex、字号均 ≥12px')
