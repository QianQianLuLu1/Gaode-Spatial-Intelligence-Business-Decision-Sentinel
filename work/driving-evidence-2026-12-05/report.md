# 应急就医路线在线实测报告

- 执行时间：2026-12-05T07:15:14.687Z → 2026-12-05T07:16:01.437Z
- 点位：长沙五一广场（预设计划锚点），应急关键词「医院」，半径 1500 m
- 结论：**已实测通过**
- 原始数据：`routes.json`；服务日志：`serve.log`；执行日志：`verify.log`

## 断言逐项

| 结果 | 断言 | 实测值 |
|---|---|---|
| 通过 | 页面启动就绪 | ready |
| 通过 | 研判流程完成 | DONE |
| 通过 | MCP 周边检索已执行 | around=3 |
| 通过 | 3D 舞台已打开 |  |
| 通过 | 应急路线存在 | driving-emergency |
| 通过 | 证据来源为 AMap.Driving | AMap.Driving |
| 通过 | 用途标记为应急就医 | emergency_care |
| 通过 | 数据模式为 realtime | realtime |
| 通过 | 距离与耗时均为正 | 1819 m / 723 s |
| 通过 | 同时存在步行路线（两类不混用） | walking/walking/driving-emergency |
| 通过 | 红色应急线已绘制（#ff6b6b / 5px） | [{"c":"#ff6b6b","w":5}] |
| 通过 | 视野已对准应急路线 |  |
| 通过 | 红线点击回调已触发 |  |
| 通过 | 证据卡已打开 | 应急就医路线 → 长沙和谐医院 |
| 通过 | 卡片含来源 | 高德 JS API 2.0 · Driving |
| 通过 | 卡片含时间 | 2026-12-05 15:15 UTC+8 |
| 通过 | 卡片含数据模式 | 实时 |
| 通过 | 卡片含距离 | 1819 m |
| 通过 | 卡片含耗时 | 12 min |
| 通过 | 卡片标题含医院名 | 应急就医路线 → 长沙和谐医院 |

## 路线事实

- 距离：1819 m
- 耗时（Driving 返回）：723 s ≈ 12 min
- 目的地：长沙和谐医院
- 几何点数：73
- 证据：tool=AMap.Driving / data_mode=realtime / as_of=2026-12-05T07:15:56.677Z

## 证据卡实读

| 字段 | 值 |
|---|---|
| 标题 | 应急就医路线 → 长沙和谐医院 |
| 证据 | AMap.Driving |
| 来源 | 高德 JS API 2.0 · Driving |
| 时间 | 2026-12-05 15:15 UTC+8 |
| 数据模式 | 实时 |
| 距离 | 1819 m |
| 耗时 | 12 min |

## 截图

- `work\driving-evidence-2026-12-05\01-red-route.png`
- `work\driving-evidence-2026-12-05\02-evidence-card.png`

## 本轮为使能实测所做的两处代码改动

1. **证据卡补距离/耗时**（`amap3dBuildOv` 路线点击回调）：`distance / duration` 原本挂在路线对象上，证据卡只读 `evidence`，导致卡片只有来源与时间。现合并进 `evidence`，并把耗时 ≥60 s 按 `min` 显示、标题拼上目的地。
2. **应急设施补坐标**（`amap3dEnrichBundle` 新增 3.5 步）：MCP 周边检索的 POI 不带 `location`（冻结样例与实测均无），Driving 拿不到终点几何，原实现永远不会触发。改为按 `keywords.emergency` 补一次 JSAPI `PlaceSearch` 取最近医院坐标；拿不到就不画线，不编造终点。每城 JSAPI 服务调用上限由 4 次升为 5 次。

两处均未改动评分模型、权重与文案键；`node work/check-html.mjs` 通过（969 标签 0 error）。
