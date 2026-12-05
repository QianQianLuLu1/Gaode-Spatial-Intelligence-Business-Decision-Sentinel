import { test } from 'node:test'
import assert from 'node:assert/strict'
import { LIMITS, buildReportHtml, escapeHtml, validateReport } from './report-template.mjs'

const baseReport = {
  reportVersion: 'v1.0',
  generatedAt: '2026-12-05T14:19:33.000Z',
  taskName: '长沙五一广场 A 铺',
  cityLabel: '长沙',
  categoryLabel: '咖啡',
  taskTypeLabel: '街边新店',
  dataModeSummary: { realtime: 8, 'frozen-sample': 0, unreachable: 0, cached: 0 },
  sections: [{ title: '结论', paragraphs: ['建议放弃：竞争密度超阈值。'] }],
  demoWatermark: false,
}

test('escapeHtml 转义全部危险字符', () => {
  assert.equal(escapeHtml('<b>"&\'</b>'), '&lt;b&gt;&quot;&amp;&#39;&lt;/b&gt;')
})

test('合法模型通过校验', () => {
  const result = validateReport(baseReport)
  assert.equal(result.ok, true)
  assert.deepEqual(result.errors, [])
})

test('非对象 / 空标题 / 无段落一律拒绝', () => {
  assert.equal(validateReport(null).ok, false)
  assert.equal(validateReport([]).ok, false)
  assert.equal(validateReport({ ...baseReport, taskName: '' }).ok, false)
  assert.equal(validateReport({ ...baseReport, sections: [] }).ok, false)
})

test('超长段落与超段数被拒绝', () => {
  const longParagraph = 'x'.repeat(LIMITS.paragraphLength + 1)
  const longResult = validateReport({ ...baseReport, sections: [{ title: 't', paragraphs: [longParagraph] }] })
  assert.equal(longResult.ok, false)
  assert.match(longResult.errors.join(''), /超长/)

  const many = Array.from({ length: LIMITS.sections + 1 }, () => ({ title: 't', paragraphs: ['p'] }))
  assert.equal(validateReport({ ...baseReport, sections: many }).ok, false)
})

test('段落含 script / javascript: 被拒绝', () => {
  const withScript = validateReport({ ...baseReport, sections: [{ title: 't', paragraphs: ['<script>alert(1)</script>'] }] })
  assert.equal(withScript.ok, false)
  const withProtocol = validateReport({ ...baseReport, sections: [{ title: 't', paragraphs: ['javascript:alert(1)'] }] })
  assert.equal(withProtocol.ok, false)
})

test('模板转义动态文本并带 CSP，不出现可执行标签', () => {
  const html = buildReportHtml({
    ...baseReport,
    taskName: '测试 <script>alert(1)</script>',
    sections: [{ title: '标题 <img>', paragraphs: ['正文 & 内容'] }],
  })
  assert.match(html, /Content-Security-Policy/)
  assert.match(html, /default-src 'none'/)
  assert.ok(!html.includes('<script>alert(1)</script>'))
  assert.ok(html.includes('&lt;script&gt;'))
  assert.ok(html.includes('正文 &amp; 内容'))
})

test('水印由 demoWatermark 或 forceWatermark 触发', () => {
  assert.ok(!buildReportHtml(baseReport).includes('不得用于付费交付'))
  assert.ok(buildReportHtml({ ...baseReport, demoWatermark: true }).includes('不得用于付费交付'))
  assert.ok(buildReportHtml(baseReport, { forceWatermark: true }).includes('不得用于付费交付'))
})
