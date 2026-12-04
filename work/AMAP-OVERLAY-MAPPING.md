# 证据 → 3D 覆盖物映射表（第 6 阶段）

核实日期：2026-12-01。本文件定义「城市证据包里的一条证据」如何变成高德 JS API 2.0 上的一个覆盖物，以及**什么时候必须不画**。

适用代码：`index.html` 内 `AMAP3D_OVERLAY_KINDS`、`amap3dBuildOv`、`amap3dBundleFromResults`、`amap3dEnrichBundle`。

## 1. 八类覆盖物映射

| 覆盖物 id | 中文名 | 官方构造器 | 几何要求 | 证据字段（InfoWindow 展示项） | 数据来源 |
|---|---|---|---|---|---|
| `poi` | POI 点位 | `AMap.Marker`（>200 点时改 `AMap.LabelMarker` + `LabelsLayer`） | 单个 `[lng,lat]` | source / tool / as_of / data_mode / name | MCP `amap_around_search`、`amap_geo`；JSAPI `PlaceSearch`；演示块实测选点 |
| `competitor` | 竞品点位 | `AMap.Marker` | 单个 `[lng,lat]` | source / tool / as_of / data_mode / name | MCP 竞品检索结果（带坐标才落点） |
| `district` | 行政区边界 | `AMap.Polygon` | 闭合环 ≥3 点 | source / as_of / data_mode / keyword / level | JSAPI `DistrictSearch`（`level:'city'`，`extensions:'all'`） |
| `bizarea` | 商圈边界 | `AMap.Polygon` | 闭合环 ≥3 点 | source / as_of / data_mode / keyword / level | JSAPI `DistrictSearch`（`level:'biz_area'`） |
| `radius` | 可达半径 | `AMap.Circle` | 圆心 + 米制半径（1–50000） | source / tool / as_of / data_mode / radius | 工具入参里的 `radius`（不猜、不换算） |
| `route` | 路径与距离 | `AMap.Polyline` | 连续 ≥2 点 | mode / source / as_of / data_mode / distance | JSAPI `Walking`/`Driving`/`Riding` 的 `steps[].path`；MCP 只给距离时**不画线** |
| `info` | 门店 / 地块详情 | `AMap.InfoWindow` | 锚点坐标 | source / as_of / data_mode / assessment | 研判结论 + 锚点；无锚点即不弹 |
| `density` | 客流与韧性分布（点位密度） | `AMap.HeatMap` | ≥8 个带坐标点，权重恒为 1 | source / as_of / data_mode / points | 上面各类点位做密度聚合，**不代表客流或韧性强度** |

## 2. 三条硬规则

1. **没有几何就不落点、不画线、不画面、不出热度。** 缺坐标的 POI、缺 `polyline` 的路径、越界半径一律只进 `skipped` / `unreachable` 清单，并在图例里写明原因，绝不插值补点。
2. **热力图只表达点位密度。** 每个点权重固定为 1，少于 8 个带坐标点就记 `points_below_threshold` 并不构造 `HeatMap`；文案固定写「客流与韧性分布（点位密度）」，避免被读成客流强度或韧性评分。
3. **每一类都能单独关。** 开关状态持久化在本地 store，关闭后该类不再落图，图例仍保留该行并标 `layer_off`，不做「静默消失」。

## 3. 缺口（gap）原因码

`no_geometry` 无几何、`bad_geometry` 坐标非法、`bad_radius` 半径越界、`no_anchor` 无锚点、`points_below_threshold` 点位不足 8、`plugin_unavailable` 插件未加载、`over_limit` 超展示上限、`layer_off` 图层关闭、`no_business_run` 未运行商业研判、`out_of_service` 高德未覆盖该区域、`service_no_data` 服务无结果、`service_error` 服务返回失败。

以上 12 个原因码在六语里都有对应文案（`amap3d.ov.gap.*`），图例按「原因×数量：标签」的格式输出。

## 4. 坐标系与坐标来源

- 项目城市点位是 WGS-84，进 3D 视图前统一经 `AMAP3D.coord.wgs84ToGcj02` 转换；覆盖物几何若来自 JSAPI / CLI，本身已是 GCJ-02，不再二次转换。
- 实测偏移量：上海 (121.4737,31.2304) WGS→GCJ 约 (121.47,31.23)（约 0.0045°），旧分享串校验时不要拿 0.05° 当阈值。

## 5. 证据包构建顺序

1. `amap3dBundleFromResults`：读当前研判步骤里的 MCP 结果，得结论与计数（多数没有坐标）。
2. 演示块 `<script id="data-amap-demo">`：给实测选点（`measured:true` 才用），`data_mode` 按 `mode:'measured'` 记为 `realtime`。
3. `amap3dEnrichBundle`：JSAPI 服务按需补几何——DistrictSearch 补边界、PlaceSearch 按关键词补 POI、Walking 补锚点到最近 POI 的路径；每次回调都校验 `AMAP3D.bundle === bundle`，切城后旧回调直接丢弃。

## 6. 与分享串的关系

`#ge_share=` 的 `a` 段保存相机，新增 `b`（板块）、`o`（`{city,kinds}`）、`g`（`{gl,sk,cli}`）。覆盖物本身不序列化——只保存「城市 + 要哪些类」，还原时按当前数据重建，避免把过期几何固化进链接。
