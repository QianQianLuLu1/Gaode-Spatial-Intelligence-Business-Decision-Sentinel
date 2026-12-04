import { readFileSync, writeFileSync } from 'node:fs';
const p = 'src/locales/zh.json';
const d = JSON.parse(readFileSync(p, 'utf8'));
d['shortcuts'] = '操作：拖动或滑动旋转地球；滚轮或双指缩放（范围 15–50 单位，不进入球体内部）；点击信标或列表项打开展签；方向键旋转、加减键缩放、Enter 选择、Esc 逐级返回；列表支持搜索与区域筛选；A 打开商业智能体；Ctrl+Shift+A 切换动效。';
const sorted = {}; for (const k of Object.keys(d).sort()) sorted[k] = d[k];
writeFileSync(p, JSON.stringify(sorted, null, 2) + '\n', 'utf8');
