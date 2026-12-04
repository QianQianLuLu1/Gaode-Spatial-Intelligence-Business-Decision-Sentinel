/* 修复前后逐 ID 对比：只读两份结果 JSON，输出 Markdown 表与分类统计 */
import fs from 'node:fs';

const ROOT = new URL('../../', import.meta.url);
const load = (f) => JSON.parse(fs.readFileSync(new URL(f, ROOT), 'utf8'));
const before = load('work/gui-evidence/baseline-main.json');
const after = load('work/gui-results.json');
const casesOf = (r) => new Map((r.targets?.main?.cases || []).map((c) => [c.id, c]));

const b = casesOf(before), a = casesOf(after);
const ids = [...new Set([...b.keys(), ...a.keys()])];
const esc = (s) => String(s || '').replace(/\|/g, '\\|').replace(/\n/g, ' ');

const rows = [];
const stat = { regression: [], resolved: [], stillFail: [], blocked: [], skipped: [], passBoth: [], missing: [] };
for (const id of ids) {
  const cb = b.get(id), ca = a.get(id);
  if (!cb || !ca) { rows.push(`| ${id} | ${cb?.status || '-'} | ${ca?.status || '-'} | 缺失 | |`); stat.missing.push(id); continue; }
  const fb = cb.checks.filter((x) => !x.pass).map((x) => x.msg).join('；') || (cb.hardError ? cb.hardError.split('\n')[0] : '') || cb.skipReason || '';
  const fa = ca.checks.filter((x) => !x.pass).map((x) => x.msg).join('；') || (ca.hardError ? ca.hardError.split('\n')[0] : '') || ca.skipReason || ca.blockedReason || '';
  let kind = '';
  if (ca.status === 'blocked') { kind = '环境阻塞'; stat.blocked.push(id); }
  else if (ca.status === 'skip') { kind = '跳过'; stat.skipped.push(id); }
  else if (cb.status === 'fail' && ca.status === 'pass') { kind = '已消解'; stat.resolved.push(id); }
  else if (cb.status !== 'fail' && ca.status === 'fail') { kind = '新回归'; stat.regression.push(id); }
  else if (cb.status === 'fail' && ca.status === 'fail') { kind = '仍失败'; stat.stillFail.push(id); }
  else if (ca.status === 'pass') { kind = '通过'; stat.passBoth.push(id); }
  rows.push(`| ${id} | ${cb.status} | ${ca.status} | ${kind} | ${esc(fb).slice(0, 90)} | ${esc(fa).slice(0, 90)} | ${ca.durationMs ?? ''} |`);
}

const md = [
  '# 主版本修复前后逐 ID 对比（74 例）',
  '',
  `- 修复前：${before.finishedAt || '基线归档'}（pass ${before.targets.main.summary.pass} / fail ${before.targets.main.summary.fail} / skip ${before.targets.main.summary.skip}）`,
  `- 修复后：${after.finishedAt || ''}（pass ${after.targets.main.summary.pass} / fail ${after.targets.main.summary.fail} / blocked ${after.targets.main.summary.blocked || 0} / skip ${after.targets.main.summary.skip}）`,
  '',
  '## 分类统计',
  '',
  `- 新回归：${stat.regression.length ? stat.regression.join('、') : '无'}`,
  `- 已消解：${stat.resolved.length} 条（${stat.resolved.join('、')}）`,
  `- 仍失败：${stat.stillFail.length ? stat.stillFail.join('、') : '无'}`,
  `- 环境阻塞：${stat.blocked.length} 条（${stat.blocked.join('、')}）`,
  `- 跳过：${stat.skipped.length} 条（${stat.skipped.join('、')}）`,
  '',
  '## 逐条明细',
  '',
  '| ID | 修复前 | 修复后 | 归类 | 修复前失败签名 | 修复后失败/跳过原因 | 耗时ms |',
  '| --- | --- | --- | --- | --- | --- | --- |',
  ...rows,
].join('\n');

fs.writeFileSync(new URL('work/gui-evidence/regression-diff.md', ROOT), md);
console.log(md.split('\n').slice(0, 14).join('\n'));
