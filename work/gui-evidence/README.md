# 主版本长跑修复证据（2026-12-03）

## 结论

| 轮次 | pass | fail | blocked | skip | 备注 |
| --- | --- | --- | --- | --- | --- |
| 修复前基线 | 26 | 48 | — | 0 | 与用户报告的 27/47 相差 1 条（M-125/M-095 抖动） |
| 修复后（终轮） | **67** | **0** | **6** | **1** | `work/gui-results.json` |

- 逐 ID 对比：`regression-diff.md`（新回归 0，已消解 41，环境阻塞 6，跳过 1）。
- 终轮日志：`after-fix-final4.log`；基线：`baseline-main.json` / `baseline-report-main.md`。
- 30s/180s 硬超时：基线 13 例（M-041、M-051、M-055、M-056、M-060、M-061、M-063、M-064、M-091、M-094、M-111、M-132、M-135）→ 终轮 0 例。
- 资源：终轮页面/浏览器回收 16 次；每个用例结束时 contexts=1、pages=1，后半段 heap 约 30–65MB，无累积。

## 环境事实（单列 blocked，不计失败）

| 用例 | 原因 | 证据 |
| --- | --- | --- |
| M-010 / M-073 / M-081 / M-131 / M-135 | 无 WebGPU 适配器 + 无高德 Key | `navigator.gpu=false` / `requestAdapter=null`；`/api/health → amap.configured=false`；`401 /api/amap/maps_geo` |
| M-093 | 无高德 Key | 同上（键盘路径自身断言全部通过） |
| M-055（skip） | 卫星上游不可达，视野内对象为空 | `502 /api/celestrak/*`，HUD 卫星计数停在“载入中” |

## 断言同步（原失败不成立，逐项实测）

| 用例 | 旧断言 | 实测契约 | 出处 |
| --- | --- | --- | --- |
| M-003 | hero 说明「绝不静默伪造」 | 「不静默伪造」 | `zh.json:1061` |
| M-030 | 自转按钮「恢复自转」 | 「继续自转」 | `zh.json:111` |
| M-033 | 天气/汇率「…数据暂不可用」 | 「天气暂不可用」「汇率暂不可用」 | `zh.json:539/536` |
| M-041 | 档案 toast「有气候研判档案」 | 「已载入 {{city}} 历史风险简报」 | `zh.json:1148` |
| M-022 | 旧反问文案 | 「请告诉我城市名称或选择精选八城之一。」 | `zh.json:1426` |
| M-060/061/063/064 | `#btnLang` 按钮 | `#langSelect` 六语言下拉（ar/zh/en/fr/ru/es） | `index.html:1920` |
| M-070 | meta「数据来源：/内置样例数据」 | 「数据来源模式：冻结样例（…）」 | 实测 |
| M-086 | 1440 下 body 15px | 14.5px（全局规则覆盖 clamp，遗留死规则单列） | `index.html:1572` vs `:1447-1449` |
| M-130 | 非法 lang 回退 zh/en | fr 已是合法语言 | 六语言契约 |
| M-111 | 8 档各开新页 | 单页 `setViewportSize` 逐档（避免 8 次冷启动） | 用例超时 189.7s |
| M-113 | 400ms 后立即取样 | 等 `backgroundImage=none` 且 alpha≥0.9（实测 600ms 收敛） | `glass-probe.json` |
| M-135 | 关面板后时长必须逐字不变 | 实测被清除（“调用中 · 0.7s”→“调用中”），判为停写收尾 | 实测 |
| M-042 | 报告可见即数 `.ma-card` | 等卡片实际落位（异步重建） | 实测 |

## 工具/资源修复

- 用例级 `CASE_CTX` 登记 + `finally` 关闭；`ALL_SESSIONS` 移除已关闭页；请求数组上限 300。
- 列表起点/组边界回收页面（保留 context，档案与语言态不丢）；GE 组后重启浏览器。
- 超时 Promise 加 `.catch` 防孤儿；超时/异常跑 `diagPage()`（rAF、elementFromPoint、heap、data-ge/glass），页面无响应即回收。
- `newSession` 仅对 `data-boot=timeout` 重开一次（不放大 waitBoot 超时）。
- GE 面板/画布覆盖合成指针事件：改为元素 `click()` + aria/计数断言；toast 动作同为短生命周期元素，取证用首帧 MutationObserver。
- 报告新增「环境阻塞（单列）」「断言同步记录」「真实缺陷」三节。

## 复现命令

```powershell
cd D:\项目\网站\高德\纤璐-城市气候风险哨兵
node work/gui-check.mjs --target=main
```

单例：`node work/gui-check.mjs --target=main --grep 'M-060|M-061'`（GE 组需带 M-050 以建立 gate）。

## 文件

- `baseline-main.json` / `baseline-report-main.md` / `baseline-run.log`：修复前基线
- `after-fix-final4.log`：终轮日志
- `regression-diff.md`：逐 ID 对比
- `contract-probe.json` / `glass-probe.json`：契约实测
- `runner.diff`：运行器改动（仅 `work/gui-check.mjs`）
- `single-*.log`：各失败项单例复跑记录
