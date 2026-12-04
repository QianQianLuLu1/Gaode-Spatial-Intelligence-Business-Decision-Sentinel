# GUI 黑盒验收报告 — 主版本（在线 + 降级组）

- 生成时间：2026-12-02T14:46:11.874Z
- 受测对象：主版本 `node serve.mjs`（http://localhost:8787），runner spawn 参数 `PORT=8787 GE_NO_ENV=1`（确定性确定性无密钥视角：零 .env、零 LLM 密钥）
- 浏览器：bundled-chromium 131.0.6778.33（headless=true，SwiftShader WebGL2）
- 工具：Playwright 1.49.1（仅 work/gui/ 开发期依赖；本轮为"验收+修复"轮，被测代码的改动逐项列于缺陷清单）
- 在线组统计：**通过 11 / 失败 3 / 跳过 0**（共 14）
- 降级组统计（?offline=1 并入在线组 M-070；--offline 为 M-071/072）：**通过 0 / 失败 0 / 跳过 0**（共 0）
- console 应用错误合计：0；应用 console 警告合计：6；本机/file:// 资源失败：1；境外上游失败：0；网络层资源加载日志 1 条（上游状态码伴生日志，单独判读）；浏览器侧外联域名：无
- 性能观测（无阈值，仅记录）：首屏 {}；一次完整研判 0.0s

## 一、逐项结果（在线组）

| 结果 | 用例 | 分组 | 名称 | 耗时 | 说明 |
|---|---|---|---|---|---|
| ❌ | M-010 | G1 CTA 一键闭环 | 点击主 CTA：面板自开并自动开始研判 | 24.0s | **失败**：console 应用警告：[auto-M-010] No available adapters. | [auto-M-010] [.WebGL-0x1dac02f9ff00]GL Driver Message (OpenGL, Performance, GL_CLOSE_PATH_NV, High): GPU stall due to ReadP | [auto-M-010] [.WebGL-0x |
| ❌ | M-011 | G1 CTA 一键闭环 | 状态机可见迁移 + 无密钥离线演示横幅（确定性无密钥演示场景） | 33.3s | **失败**：Cannot set properties of undefined (setting 'pipelineMs') |
| ✅ | M-012 | G1 CTA 一键闭环 | 步骤时间线：九步、工具中文名、耗时、成功标记 | 2.9s | — |
| ✅ | M-013 | G1 CTA 一键闭环 | 分灾种风险卡：三重编码（形状+文字+颜色）与三行要素 | 4.0s | — |
| ✅ | M-014 | G1 CTA 一键闭环 | SDG 指标映射：六分组、“无公开可比数据”明示、“国家层面”标签 | 5.6s | — |
| ✅ | M-015 | G1 CTA 一键闭环 | 行动建议 + 免责声明 | 0.1s | — |
| ✅ | M-016 | G1 CTA 一键闭环 | 证据链：与步骤等长、含来源与耗时 | 4.5s | — |
| ✅ | M-017 | G1 CTA 一键闭环 | 机器校验行（审计结果对用户透明） | 0.0s | — |
| ✅ | M-018 | G1 CTA 一键闭环 | meta 数据模式标注：live 来源或样例标注（诚实性不变量） | 0.0s | — |
| ✅ | M-019 | G1 CTA 一键闭环 | 导出①复制简报：toast（含 role 语义）+ 剪贴板内容 | 9.2s | — |
| ❌ | M-124 | G13 分区渲染 | 加载态：15 板块骨架 + aria-busy + 不显示历史档案 | 8.7s | **失败**：console 应用警告：[auto-M-010] No available adapters. |
| ✅ | M-125 | G13 分区渲染 | 五态可见：ready / empty / absent / error 文案与 data-state 一致 | 7.9s | — |
| ✅ | M-126 | G13 分区渲染 | 单块隔离：改摘要只重绘摘要块，证据链不变 | 2.5s | — |
| ✅ | M-127 | G13 分区渲染 | 可访问性与动效降级：group / aria-label / status + 骨架不动画 | 2.1s | — |

## 三、缺陷清单

### [P0] M-010 点击主 CTA：面板自开并自动开始研判
- 现象：console 应用警告：[auto-M-010] No available adapters. | [auto-M-010] [.WebGL-0x1dac02f9ff00]GL Driver Message (OpenGL, Performance, GL_CLOSE_PATH_NV, High): GPU stall due to ReadP | [auto-M-010] [.WebGL-0x1dac02f9ff00]GL Driver Message (OpenGL, Performance, GL_CLOSE_PATH_NV, High): GPU stall due to ReadP | [auto-M-01；本机/file:// 加载失败 1 条（不存在的路径或代理自身 5xx，502/503/504 的上游不可达语义不计入）：401 http://localhost:8787/api/amap/maps_geo
- 复现：`node work/gui-check.mjs --target=main --grep M-010`（或按用例名手工操作）
- 证据截图：`work\gui-artifacts\main\M-010-面板自开.png`

### [P0] M-011 状态机可见迁移 + 无密钥离线演示横幅（确定性无密钥演示场景）
- 现象：Cannot set properties of undefined (setting 'pipelineMs')
- 复现：`node work/gui-check.mjs --target=main --grep M-011`（或按用例名手工操作）
- 证据截图：`work\gui-artifacts\main\M-011-on-error.png`

### [P1] M-124 加载态：15 板块骨架 + aria-busy + 不显示历史档案
- 现象：console 应用警告：[auto-M-010] No available adapters.
- 复现：`node work/gui-check.mjs --target=main --grep M-124`（或按用例名手工操作）
- 证据截图：`work\gui-artifacts\main\M-124-分区-加载骨架.png`

## 四、跳过用例与环境备注

本轮零未捕获异常。历史留档的低频 `Maximum call stack size exceeded`（run2 M-080 / run3 M-070）**已于本轮定位并修复**：`renderRatesDegraded` 只要 `ratesCache` 为真就回投 `renderRatesData`，而后者判的仍是"缓存里有无本币"，源侧部分覆盖时无界互递归；回归用例 M-074 以打桩的部分覆盖 payload（USD/EUR/JPY 之外币种缺失）固定复现，修复前必红、修复后绿。

无跳过用例。

## 五、口径说明

- **黑盒边界**：仅经 DOM/可见文本/截图/network/console 断言；未使用 ?ma_debug / ?ge_debug 白盒钩子（与既有自测分工）。
- **诚实性双分支**：对上游真实状态敏感的用例（天气/汇率/meta），断言“真实数据（带来源）或诚实错误文案”二选一，实际分支记录于用例 notes；出现无标注假数据才判失败。
- **离线诚实性归属**：?offline=1 与 --offline 下，冻结样例经真实契约通路返回（data_mode=live、来源照常署名），页面横幅「离线演示模式，数据为模拟数据」承担诚实标注；「（内置样例）」卡片级标注是"真实上游不可达"专用兜底，两种口径均为诚实呈现。
- **console 口径**：页面 JS 异常/显式 error = 应用错误；favicon 404、HTTP 状态码伴生日志（Failed to load resource）单独归类判读，不计应用错误（2026-10-07 起预览构建已剥离 importmap，原 file:// 模块路径噪声不复存在）。
- **无密钥确定性**：serve 以 GE_NO_ENV=1 启动，/api/llm/exchange 返回 demo 语义 → LLM live 模式（真实对话追问、实时规划）属"需密钥"范畴，按纪律不覆盖，见手工清单。
- **HTML 有效性**：在线 validator.w3.org 受审批策略限制不可 POST，改用本地两层替代——Layer A `node work/check-html.mjs`（markup 不变量规则，error 必须 0、warning ⊆ 豁免集，与 Nu v26.10.2 基线 w3c-result.json 对账）+ Layer B 用例 M-122（浏览器真实 HTML5 解析差分，抓错误嵌套）。本轮改动了 index.html，两项均须重跑。

## 六、重跑命令与环境前提

```bash
# 前置：清理端口残留（netstat -ano | findstr :8787 → taskkill /PID <pid> /F）
node work/gui-check.mjs --target=main        # 在线组（需外网：Open-Meteo / USGS / GDACS / CelesTrak 等）
node work/gui-check.mjs --target=offline     # 降级组（零外网，端口 8892）
node work/gui-check.mjs --target=all         # 全量
```

环境前提：Node 20+（Playwright engines 约束）；系统 Edge/Chrome；首次运行先 `cd work/gui && npm install`（Playwright 1.49.1，lockfile 锁定）。