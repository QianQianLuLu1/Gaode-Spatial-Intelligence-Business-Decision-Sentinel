/* P1/P2 parity 门禁：
   1) 同一演示点位，旧评分模型 vs 工作台 evaluateSite，输出差异表；
   2) 演示视图 vs 工作台 evaluateTask 的跨视图结论硬校验。
   用法：node work/check-parity.mjs [--strict]
   默认：差异能归入已登记原因码即通过（P1 目标是暴露差异，不是掩盖）；
   --strict：任何旧模型差异都失败（P2 统一口径后使用）；跨视图断言始终严格。

   为什么调用 vitest：evaluateSite 是 TS + 无扩展名 import，Node 不能直接加载；
   项目已有 vitest，用它按同一份源码跑对照，不复制第二份判定逻辑。 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const APP = join(ROOT, 'app');
const VITEST = join(APP, 'node_modules', 'vitest', 'vitest.mjs');
const STRICT = process.argv.includes('--strict');

if (!existsSync(VITEST)) {
  console.error('[parity] 未找到 vitest：' + VITEST);
  console.error('[parity] 先执行 npm --prefix app install');
  process.exit(2);
}

const result = spawnSync(
  process.execPath,
  [VITEST, 'run', 'src/__tests__/parity.spec.ts', 'src/__tests__/demo-parity.spec.ts'],
  {
    cwd: APP,
    stdio: 'inherit',
    env: { ...process.env, PARITY_STRICT: STRICT ? '1' : '0' },
  },
);

if (result.error) {
  console.error('[parity] 启动 vitest 失败：', result.error.message);
  process.exit(2);
}
process.exit(result.status ?? 1);
