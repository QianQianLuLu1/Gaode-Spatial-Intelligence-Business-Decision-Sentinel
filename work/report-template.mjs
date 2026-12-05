/**
 * 报告 PDF 的固定模板：只接受 ReportModel，不接任意 HTML。
 *
 * 为什么在这里做校验而不是在 serve.mjs：
 *  - 校验与转义必须同一处失败，避免「路由校验了、模板没转义」这类裂口；
 *  - 本模块零依赖，便于用 node:test 单测，不必拉起浏览器。
 */

export const LIMITS = Object.freeze({
  title: 120,
  sections: 40,
  paragraphsPerSection: 20,
  paragraphLength: 4_000,
  bodyBytes: 512 * 1024,
});

const MODE_LABEL = {
  realtime: '实时',
  cached: '缓存',
  'frozen-sample': '冻结样例',
  unreachable: '不可达',
};

const UNSAFE = /<\s*(script|iframe|object|embed)\b|javascript:/i;

export function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isText(value, max) {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= max;
}

/**
 * 校验外部报告模型：非法即整单拒绝并给出去因，不做「部分渲染」。
 * @returns {{ ok: boolean, errors: string[], report: object | null }}
 */
export function validateReport(input) {
  const errors = [];
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, errors: ['报告模型必须是对象'], report: null };
  }
  let size = 0;
  try {
    size = Buffer.byteLength(JSON.stringify(input));
  } catch {
    return { ok: false, errors: ['报告模型无法序列化（可能存在循环引用）'], report: null };
  }
  if (size > LIMITS.bodyBytes) errors.push(`报告体积超过 ${LIMITS.bodyBytes} 字节`);

  const title = input.taskName;
  if (!isText(title, LIMITS.title)) errors.push(`任务名缺失或超过 ${LIMITS.title} 字`);

  const sections = input.sections;
  if (!Array.isArray(sections) || sections.length === 0) {
    errors.push('报告必须包含至少 1 段');
  } else if (sections.length > LIMITS.sections) {
    errors.push(`段数超过 ${LIMITS.sections}`);
  } else {
    sections.forEach((section, index) => {
      const at = `第 ${index + 1} 段`;
      if (!section || typeof section !== 'object') {
        errors.push(`${at} 不是对象`);
        return;
      }
      if (!isText(section.title, LIMITS.title)) errors.push(`${at} 标题缺失或超过 ${LIMITS.title} 字`);
      const paragraphs = section.paragraphs;
      if (!Array.isArray(paragraphs) || paragraphs.length === 0) {
        errors.push(`${at} 缺少正文`);
        return;
      }
      if (paragraphs.length > LIMITS.paragraphsPerSection) {
        errors.push(`${at} 正文段数超过 ${LIMITS.paragraphsPerSection}`);
      }
      paragraphs.forEach((text, pIndex) => {
        if (typeof text !== 'string' || text.length > LIMITS.paragraphLength) {
          errors.push(`${at} 第 ${pIndex + 1} 行超长或非文本`);
        } else if (UNSAFE.test(text)) {
          errors.push(`${at} 第 ${pIndex + 1} 行含不允许的标签或协议`);
        }
      });
    });
  }

  if (errors.length) return { ok: false, errors, report: null };
  return { ok: true, errors: [], report: input };
}

function modeTags(summary) {
  if (!summary || typeof summary !== 'object') return '';
  return Object.entries(summary)
    .filter(([, count]) => Number(count) > 0)
    .map(([mode, count]) => `<span class="tag">${escapeHtml(MODE_LABEL[mode] || mode)} ${escapeHtml(count)}</span>`)
    .join('');
}

/**
 * 生成 A4 HTML。所有动态文本一律转义；CSP 禁掉一切外部资源，
 * 保证渲染进程不会因为模型里的字符串去拉网络或读本地文件。
 */
export function buildReportHtml(report, options = {}) {
  const watermark = options.watermark !== false && (report.demoWatermark === true || options.forceWatermark === true);
  const generatedAt = report.generatedAt ? new Date(report.generatedAt) : new Date();
  const generatedText = Number.isFinite(generatedAt.getTime())
    ? generatedAt.toLocaleString('zh-CN', { hour12: false })
    : '时间未知';

  const sections = (report.sections || [])
    .map(
      (section, index) => `
      <section class="section">
        <h2>${index + 1}. ${escapeHtml(section.title)}</h2>
        ${section.paragraphs.map((text) => `<p>${escapeHtml(text)}</p>`).join('')}
      </section>`,
    )
    .join('');

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:;">
<title>${escapeHtml(report.taskName)}</title>
<style>
  @page { size: A4; margin: 16mm 15mm; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: "Microsoft YaHei", "Noto Sans CJK SC", "Source Han Sans SC", "PingFang SC", sans-serif; color: #1c211d; font-size: 10.5pt; line-height: 1.55; }
  @media screen { body { padding: 16mm 15mm; } }
  .sheet { position: relative; }
  .watermark { position: fixed; inset: 0; display: flex; align-items: center; justify-content: center; font-size: 26pt; font-weight: 700; letter-spacing: 0.12em; color: rgba(198,134,26,0.10); transform: rotate(-24deg); pointer-events: none; }
  .head { display: flex; justify-content: space-between; gap: 12mm; border-bottom: 1.2pt solid #1c211d; padding-bottom: 4mm; }
  .eyebrow { font-size: 8.5pt; color: #6b7269; letter-spacing: 0.08em; margin: 0; }
  h1 { font-size: 17pt; margin: 2mm 0 1mm; letter-spacing: -0.01em; }
  .sub { font-size: 9pt; color: #6b7269; margin: 0; }
  .meta { text-align: right; font-size: 8.5pt; color: #6b7269; flex-shrink: 0; }
  .meta strong { display: block; color: #1c211d; font-size: 9.5pt; }
  .tags { margin: 3mm 0 5mm; display: flex; flex-wrap: wrap; gap: 2mm; }
  .tag { border: 0.6pt solid #c9cec7; border-radius: 2mm; padding: 0.6mm 2mm; font-size: 8pt; color: #3c443b; }
  .section { margin-bottom: 4mm; break-inside: avoid; }
  h2 { font-size: 11pt; border-bottom: 0.6pt solid #d7dbd4; padding-bottom: 1mm; margin: 0 0 1.5mm; }
  p { margin: 0 0 1.2mm; text-align: justify; }
  .foot { margin-top: 6mm; padding-top: 2.5mm; border-top: 0.6pt solid #d7dbd4; color: #6b7269; font-size: 8pt; }
</style>
</head>
<body>
  <div class="sheet">
    ${watermark ? '<div class="watermark">演示数据 · 不得用于付费交付</div>' : ''}
    <header class="head">
      <div>
        <p class="eyebrow">选址尽调报告 · ${escapeHtml(report.reportVersion || 'v0')}</p>
        <h1>${escapeHtml(report.taskName)}</h1>
        <p class="sub">${escapeHtml(report.cityLabel || '')} · ${escapeHtml(report.categoryLabel || '')} · ${escapeHtml(report.taskTypeLabel || '')}</p>
      </div>
      <div class="meta">生成时间<strong>${escapeHtml(generatedText)}</strong></div>
    </header>
    <div class="tags">${modeTags(report.dataModeSummary)}</div>
    ${sections}
    <footer class="foot">
      本报告由选址工作台生成；空间事实来自高德地图，气候数据来自 Open-Meteo/气候工具箱，成本由客户提供。
      报告不构成营收保证或投资建议。
    </footer>
  </div>
</body>
</html>`;
}
