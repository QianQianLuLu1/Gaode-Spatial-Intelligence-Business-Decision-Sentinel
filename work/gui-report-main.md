# GUI 黑盒验收报告 — 主版本（在线 + 降级组）

- 生成时间：2026-12-04T12:10:29.393Z
- 受测对象：主版本 `node serve.mjs`（http://localhost:8787），runner spawn 参数 `PORT=8787 GE_NO_ENV=1`（确定性无密钥视角：零 .env、零 LLM 密钥）
- 浏览器：msedge 157.0.4341.42（headless=true，SwiftShader WebGL2）
- 工具：Playwright 1.65.2（仅 work/gui/ 开发期依赖；本轮为"验收+修复"轮，被测代码的改动逐项列于缺陷清单）
- 环境探测：{"main":{"llm":{"state":"missing","mode":"demo","evidence":"POST /api/llm/exchange → HTTP 200, mode=demo"},"amap":{"state":"missing","mode":"unreachable","reason":"amap_key_missing","evidence":"GET /api/health → amap.configured=false, mode=unreachable"},"gpu":{"state":"missing","evidence":"navigator.gpu=false, requestAdapter=null"}}}
- 在线组统计：**通过 4 / 失败 0 / 环境阻塞 0 / 跳过 0**（共 4）
- 降级组统计（?offline=1 并入在线组 M-070；--offline 为 M-071/072）：**通过 0 / 失败 0 / 环境阻塞 0 / 跳过 0**（共 0）
- console 应用错误合计：0；应用 console 警告合计：0；本机/file:// 资源失败：0；环境事实（适配器 2 条 / Key 缺失 0 条）；境外上游失败：0；网络层资源加载日志 0 条（上游状态码伴生日志，单独判读）；浏览器侧外联域名：无
- 性能观测（无阈值，仅记录）：首屏 {}；一次完整研判 0.0s；页面/浏览器回收 1 次（分组边界与异常路径）

## 一、逐项结果（在线组）

| 结果 | 用例 | 分组 | 名称 | 耗时 | 说明 |
|---|---|---|---|---|---|
| ✅ | M-124 | G13 分区渲染 | 加载态：全部板块骨架 + 加载环 + aria-busy + 不显示历史档案 | 1.7s | — |
| ✅ | M-125 | G13 分区渲染 | 五态可见：ready / empty / absent / error 文案与 data-state 一致 | 1.3s | — |
| ✅ | M-126 | G13 分区渲染 | 单块隔离：改摘要只重绘摘要块，证据链不变 | 0.8s | — |
| ✅ | M-127 | G13 分区渲染 | 可访问性与动效降级：group / aria-label / status + 骨架不动画 | 0.6s | — |

## 三、缺陷清单（真实失败）

无未通过用例。
## 四、环境阻塞（单列，不计 failed）

无环境阻塞用例。

## 五、断言同步记录（原失败不成立）

无断言同步项。

## 六、跳过用例与环境备注

本轮零未捕获异常。历史留档的低频 `Maximum call stack size exceeded`（run2 M-080 / run3 M-070）**已于本轮定位并修复**：`renderRatesDegraded` 只要 `ratesCache` 为真就回投 `renderRatesData`，而后者判的仍是"缓存里有无本币"，源侧部分覆盖时无界互递归；回归用例 M-074 以打桩的部分覆盖 payload（USD/EUR/JPY 之外币种缺失）固定复现，修复前必红、修复后绿。

无跳过用例。

## 七、口径说明

- **黑盒边界**：仅经 DOM/可见文本/截图/network/console 断言；未使用 ?ma_debug / ?ge_debug 白盒钩子（与既有自测分工）。
- **诚实性双分支**：对上游真实状态敏感的用例（天气/汇率/meta），断言“真实数据（带来源）或诚实错误文案”二选一，实际分支记录于用例 notes；出现无标注假数据才判失败。
- **离线诚实性归属**：?offline=1 与 --offline 下，冻结样例经真实契约通路返回（data_mode=live、来源照常署名），页面横幅「离线演示模式，数据为模拟数据」承担诚实标注；「（内置样例）」卡片级标注是"真实上游不可达"专用兜底，两种口径均为诚实呈现。
- **console 口径**：页面 JS 异常/显式 error = 应用错误；favicon 404、HTTP 状态码伴生日志（Failed to load resource）单独归类判读，不计应用错误（2026-10-07 起预览构建已剥离 importmap，原 file:// 模块路径噪声不复存在）。
- **无密钥确定性**：serve 以 GE_NO_ENV=1 启动，/api/llm/exchange 返回 demo 语义 → LLM live 模式（真实对话追问、实时规划）属"需密钥"范畴，按纪律不覆盖，见手工清单。
- **环境事实单列**：启动时探测 `/api/health`（amap.configured）、`/api/llm/exchange`（demo/real）与 `navigator.gpu.requestAdapter()`；只有「该例全部失败项均由探测证据解释」才记 `blocked`，其真实断言仍执行并保留结果，不伪造通过、不改写断言。
- **资源回收**：用例级上下文在 finally 统一关闭；组边界换新页面，G4（GE/Cesium）结束回收浏览器；超时/异常后若页面 rAF 不响应则立即换页，避免 30s 点击级联排队。
- **HTML 有效性**：在线 validator.w3.org 受审批策略限制不可 POST，改用本地两层替代——Layer A `node work/check-html.mjs`（markup 不变量规则，error 必须 0、warning ⊆ 豁免集，与 Nu v26.10.2 基线 w3c-result.json 对账）+ Layer B 用例 M-122（浏览器真实 HTML5 解析差分，抓错误嵌套）。本轮改动了 index.html，两项均须重跑。

## 八、重跑命令与环境前提

```bash
# 前置：清理端口残留（netstat -ano | findstr :8787 → taskkill /PID <pid> /F）
node work/gui-check.mjs --target=main        # 在线组（需外网：Open-Meteo / USGS / GDACS / CelesTrak 等）
node work/gui-check.mjs --target=offline     # 降级组（零外网，端口 8892）
node work/gui-check.mjs --target=all         # 全量
```

环境前提：Node 20+（Playwright engines 约束）；系统 Edge/Chrome；首次运行先 `cd work/gui && npm install`（Playwright 1.65.2，lockfile 锁定）。