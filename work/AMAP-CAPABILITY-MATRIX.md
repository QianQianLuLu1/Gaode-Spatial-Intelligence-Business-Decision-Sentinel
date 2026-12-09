# 高德能力对照表（AMAP-CAPABILITY-MATRIX）

> 唯一用途：把「高德官方能力 → 当前落点 → 缺口 → 优先级」台账化，作为能力状态迁移的**唯一台账**。
> 登记原则：**只登记实读核实过的代码事实**（文件 + 函数名为锚点）；未实读的一律记为「未使用」，不按建议文档推测。
> 与 legacy 的分工：legacy 旧页能力只作为对照列出现（入口与资产清单见 `work/legacy/README.md`）；本表覆盖**当前工作台（`app/`）与 `/demo`**，已删除的旧能力登记文档不再维护。
> 核对日期：2026-12-08　适用入口：`/` → `/workbench/`（`app/` 构建产物）与 `/demo`。

## 一、归属四态定义

| 归属 | 含义 |
|---|---|
| 当前工作台 | 由 `app/src` 代码实际调用，随 `/workbench/` 交付 |
| `/demo` | 由 `app/src/demo` 实际调用；注意 `DemoApp.vue` 复用 `components/MapPanel.vue`，因此地图类能力与工作台同源 |
| legacy | 仅存在于 `legacy/index-2026-12-05.html` 归档，**不回流** |
| 未使用 | 全仓无实际调用（插件清单里出现过也只算「声明」） |

## 二、JS API 2.0 地图与 3D 参数

| 能力（官方接口/参数） | 落点 | 归属 | 数据态 | 缺口 | 优先级 |
|---|---|---|---|---|---|
| 3D 视图 `viewMode:'3D'`（需 JS API ≥ v1.4.0） | `app/src/map/map.ts` `createMap()`（`version:'2.0'` 由 `loader.ts` 传入） | 当前工作台 + `/demo` | — | 无 | 已完成 |
| `pitch`（0–83） | `map/view-evidence.ts` 四相机预设（格局 0°/临街 45°/入口 60°/竞品 30°）+ `MapPanel.vue` 工具条；`map.ts` 初始 45° | 当前工作台 | — | 无（镜头已知变化写入视角证据） | 已实测（2026-12-09：14/0/0、17/45/108、18/60/108、16/30/0） |
| `rotation`（0–360） | 四个预设里 street/entrance 取步行 LineString 主轴方位角（`accessBearing()`）；无几何回落 0° 并标 `proxy`；`AMap.ControlBar` 仍可手调 | 当前工作台 | — | 入口文本尚未转坐标（主轴取的是「步行线首→尾」，不是门店门朝向） | 已实测（临街/入口 rotation=108°，与步行轨迹一致） |
| `rotateEnable` / `pitchEnable`（默认 true） | 未显式设置（用官方默认） | 当前工作台 | — | 无 | 已确认（沿用默认） |
| `AMap.ControlBar`（旋转控件） | `MapPanel.vue` `attachNavigationControls()` 异步 `AMap.plugin` 挂载右上角 | 当前工作台 | — | 无 | 已完成（P1-1） |
| `AMap.ToolBar`（缩放控件） | 同上 | 当前工作台 | — | 无 | 已完成（P1-1） |
| 3D 楼块 `buildings:true` | `map/layers.ts` `setBuildingsVisible()`（官方 `setFeatures` 运行时切换） | 当前工作台 | — | 无 | 已完成（默认开，可切） |
| 实时路况 `AMap.TileLayer.Traffic` | `map/layers.ts` `createTrafficLayer()` + `MapPanel.vue` 开关；类缺失/挂载失败标「不可用」 | 当前工作台 | — | 路况数据是否真有返回未逐个 tile 校验 | 部分（默认关，可切） |
| 无级别缩放 `zooms:[2,20]` | 未显式；用官方默认缩放范围 | 当前工作台 | — | 仅需在图层/镜头面板显示当前 zoom（视角证据已带 zoom） | 部分（证据含 zoom） |
| 3D 地形 `terrain:true`（仅 v2.1Beta） | 无 | 未使用 | — | **设置页只写「实验项默认关」，开关不接线（P2-2）**：官方 v2.1Beta 参数未逐字核实，禁止成为判定前置 | 不做 |
| 底图/卫星/路网 TileLayer | `map/layers.ts` `createBaseLayerController()`（标准 `TileLayer` / 卫星 `Satellite` + `RoadNet` 叠路网）→ `MapPanel` 底图切换；`setLayers` 失败即标不可用 | 当前工作台 | 随底图 | 无 | 已实测（2026-12-09：卫星影像+路网整屏、切回标准正常，归因常驻） |

## 三、UI 组件类（海量数据与行政区）

| 能力 | 落点 | 归属 | 数据态 | 缺口 | 优先级 |
|---|---|---|---|---|---|
| `AMap.PointSimplifier`（海量点） | 无 | 未使用 | — | **不做（P2-2）**：属 AMapUI 组件库，官方「简介」已声明该库不再更新维护、建议改用 LOCA 与 JSAPI 其他功能；改用 LOCA 点位层阈值（`POINT_SIMPLIFIER_THRESHOLD=3000`）与去重，不引入停更依赖 | 不做 |
| `AMap.PathSimplifier`（轨迹） | 无（步行/驾车路径用 `AMap.Polyline`：`map/overlays.ts` `renderOverlays()`） | 未使用 | — | **不做（P2-2）**：同上属停更的 AMapUI；现有轨迹量级直接走 LOCA 线层 | 不做 |
| `AMap.DistrictExplorer`（行政区浏览） | 无 | 未使用 | — | **不做（P2-2）**：AMapUI 已停更；行政区走官方 REST `district`（`services/amap.ts`）＋原生 `Polygon` | 不做 |
| `AMap.DistrictCluster`（行政区聚合） | 无 | 未使用 | — | **不做（P2-2）**：同上；聚合改用原生 `Marker`/`Polygon` + LOCA，不为聚合引入后端 | 不做 |
| `AMap.DistrictSearch` 插件 | `loader.ts` plugins 已声明，**从未实例化**；边界走 REST：`services/amap.ts` `maps_district_search` → `services/collect.ts` `districtBoundary()` → `map/overlays.ts` 画 Polygon | 声明未使用 | `realtime`（REST） | 保持 REST 口径即可，无 | 不做 |
| `AMap.Scale` | 无 | 未使用 | — | 无 | 不做 |

> AMapUI 停更结论（P2-2，官方原文）：<https://lbs.amap.com/api/amap-ui/intro> 首段写「本组件库已不再更新维护，如果有相关需求请使用 LOCA 和 JSAPI 其他功能代替」。`PointSimplifier`/`PathSimplifier`/`DistrictExplorer`/`DistrictCluster` 均属该库，因此本轮不引入；聚合仍走原生 `Polygon`/`Marker` 与 LOCA 图层，不为聚合引入后端。

## 四、PlaceSearch 交互检索

| 能力 | 落点 | 归属 | 数据态 | 缺口 | 优先级 |
|---|---|---|---|---|---|
| `AMap.PlaceSearch` 插件本体 | `map/place-search.ts` `searchPoi()`（`new ctor(searchOptions)` + `plugin(['AMap.PlaceSearch'])`），面板 `components/PoiSearchPanel.vue` 挂在 `WorkbenchView` | 当前工作台 | `realtime`（成功）/ `unreachable`（失败写 `poi` 槽） | 无 | 已完成（P0-2） |
| `pageSize` / `pageIndex` / `citylimit` | `place-search.ts` `POI_PREVIEW_SIZE=20`、`POI_EVIDENCE_SIZE=50`、`POI_PAGE_LIMIT=100`、`normalizePage()` 钳制 1–100、`citylimit:true` + `city` 取本轮城市 | 当前工作台 | 同上 | 无 | 已完成（P0-2） |
| `map` 回挂 Marker / `autoFitView` | `place-search.ts`：仅当传入 `map` 且 `basemap` 槽为 `realtime` 才挂 `map`；`autoFitView` 只由调用方按「定位到候选」显式开启 | 当前工作台 | 同上 | 无 | 已完成（P0-2） |
| 候选回灌（草稿区 → 提升为候选，≤3） | `stores/task.ts` `promotePoiToCandidate()`：按 `poiUid` 去重、候选满 3 抛 `candidateLimit`、已决策/归档任务拒收 | 当前工作台 | — | 无 | 已完成（P0-2） |

## 五、LOCA 数据可视化 2.0

| 能力 | 落点 | 归属 | 数据态 | 缺口 | 优先级 |
|---|---|---|---|---|---|
| LOCA 加载（官方 loader `Loca:{version:'2.0.0'}`） | `loader.ts` `loadAmap()`；`getLoca()` 暴露 `window.Loca` | 当前工作台 + `/demo` | 随底图 | 加载本身可用（`window.Loca.version = 2.0.0`）；图层层见下一行 | 已完成（加载） |
| 热力层（**点位密度口径**） | `map/heat.ts` 纯数据（`heatPointsOf()`/`heatFeatureCollection()`）；图层由 `map/loca-evidence.ts` 的单容器适配器挂 `Loca.HeatMapLayer`（`setSource`+`setStyle{radius,unit,gradient,opacity}`+`show/hide`） | 当前工作台 + `/demo` | 随底图（实测 `realtime`） | 运行时已实测成图（27 点，Key 环境），能力灯 `loca = realtime/OK`；口径仍是点位密度，**不是客流** | 已完成（P1-3） |
| 点位层（LOCA 实现） | `map/loca-evidence.ts` `Loca.PointLayer`，数据来自证据 POI 摘要（按 uid/名称+坐标去重）；>3000 点按等距抽样真降采样并标 `SIMPLIFIED` | 当前工作台 + `/demo` | 随底图（实测 `realtime`） | 降采样后统计数与实际绘制数一致；3000+ 压测仍只在单测覆盖 | 已实测（2026-12-09：27 点成图；`SIMPLIFIED` 单测） |
| 线层（步行路径） | `map/loca-evidence.ts` `Loca.LineLayer`，数据来自 `Evidence.geometry` 的 LineString | 当前工作台 + `/demo` | 随底图（实测 `realtime`） | 只有真实采集到 LineString 才画；无该几何的证据不产线（实测 demo 1 条） | 已完成（P1-3，数据依赖） |
| 面层（范围面 / 网格） | `map/loca-evidence.ts`：`districtFeatures()` 取证据 Polygon（商圈/行政区）→ `Loca.PolygonLayer`；`gridFeatures()` 按约 160 m 格计数 → `Loca.PolygonLayer`（网格密度，不是客流）；原生 `Polygon` 仍画商圈边界 | 当前工作台 | 随底图 | 网格/范围面用已核实的 `PolygonLayer` 实现（2.0 手册未给出 Grid/District 构造契约，不编造类名）；demo 无 Polygon 证据时范围面如实 NO_DATA | 已实测（网格 21 格成图；范围面无数据如实标灰） |
| 柱状层（候选评分高度） | `map/loca-evidence.ts` `Loca.PrismLayer`，高度 = 评分/10×40 m；俯仰 <45° 自动隐藏；`addAnimate` 呼吸动画失败只记事件不影响图层 | 当前工作台 | 随底图 | 评分来自 `BatchOutcome.ranked`；动画参数仍待有评分场景复测 | 部分实测（2026-12-09：无评分时 NO_DATA 不画柱） |
| 连线层（候选↔步行起点） | `map/loca-evidence.ts` `linkFeatures()` → `Loca.LineLayer`（虚线）；只连真实走过的线段 | 当前工作台 | 随底图 | 无路径证据不画线 | 已实测（demo 1 条连线成图） |
| 建筑层 / 轨迹层 | 无 | 未使用 | — | 叙事镜头，仅 `/demo` | P2-1 |
| `GLCustomLayer`（Three.js 共享上下文） | 无；legacy 实验项 `earth.amap_glcustom` 默认关 | legacy | — | 与 LOCA 抢上下文：LOCA 启用时强制关 | P2-2 |

> 报告口径修正（P1-3 更新）：报告称「LOCA 在当前工作台零落点」在改造前成立——虽然热力层代码一直在（`map/heat.ts`）、`window.Loca` 也能加载，但图层从未建起来（旧实现用 1.3 的 `setOptions/setData/setVisible`，2.0 已移除）。P1-3 按 `work/AMAP-LOCA-API-CHECK.md` 迁到 2.0 单容器适配器后，点位/热力/线/柱四类图层已实测成图（能力灯 `loca = realtime/OK`）；柱状层依赖评分数据，demo 快照无评分时显示「无数据」。客流代理指标仍未引入，热力只表示点位密度。

## 六、Key、安全与降级

| 能力 | 落点 | 归属 | 数据态 | 缺口 | 优先级 |
|---|---|---|---|---|---|
| Web 端 Key + 安全密钥闭环 | `services/keys.ts`（`sentinel.amap-keys.v1`）→ `map/config.ts` `readMapConfig()` → `map/loader.ts` `loadAmap()`（load 前设 `window._AMapSecurityConfig`：`serviceHost` 优先，否则 `securityJsCode`）；`map/capabilities.ts` `applyEnvironment()` / `markJsapiFailed()` 同步写槽 | 当前工作台 + `/demo` | 槽内 `realtime`/`unreachable` | 无（原因码 `NO_JSAPI_KEY`/`NO_SECURITY_CODE`/`SECURITY_FAILED`/`LOAD_FAILED`/`WEBGL_UNAVAILABLE`/`FILE_PROTOCOL`） | 已完成（P0-1/P0-3） |
| Web 服务 Key（REST 直调） | `services/amap.ts` `callAmapTool()`（`restapi.amap.com/v3`，**12 个工具**：geo / regeo / place around / place text / place polygon / place detail / inputtips / direction walking / driving / distance / weather / district）；`markRestSuccess()` / `markRestFailure()` 写 `rest` 槽；代理通道缺本机 Key 记 `PROXY_SAFE` | 当前工作台 | 成功一律 `realtime`；失败抛 `AmapError` 并落 `unreachable`（无 `cached` 层，`app/README.md` 已写明） | 开发测试 Key QPS 较低：连续验收时曾触发 `CUQPS_HAS_EXCEEDED_THE_LIMIT`，代码如实标「未穷尽」而非伪造精确值 | 已实测（2026-12-09：6 工具逐个有响应，8 类路径进真实采集链路） |
| 四态 `data_mode` | 事实证据：`services/collect.ts` `evidenceOf()`、`services/climate.ts`；展示：`legend.ts` + `MapPanel` 徽标；能力槽：`capabilities.ts` 每槽 `{ mode, reason, at }` | 当前工作台 | `realtime`/`cached`/`frozen-sample`/`unreachable` | 无 | 已完成（P0-1） |
| 能力健康灯 / 五槽 | `map/capabilities.ts` `CAPABILITY_SLOTS = ['basemap','poi','loca','rest','tileFallback']` + 15 个原因码（含 `PROXY_SAFE` / `KEY_EXPOSED`）；`components/CapabilityLamp.vue` 挂在 `AppShell.vue` | 当前工作台 + `/demo` | 随各槽 | 无（`unreachable` 不显示数值） | 已完成（P0-1 / P2-1） |
| 离线草图（无 Key 兜底） | `MapPanel.vue` `status='disabled'` 分支：坐标列表占位，不发请求、不伪装加载；`markSketch()` 写 `tileFallback`（有坐标 `cached` / 无坐标 `unreachable`） | 当前工作台 + `/demo` | `cached` / `unreachable` | 无 | 已完成（P0-1） |

## 七、合规：归因与审图号

| 项 | 现状 | 归属 | 缺口 | 优先级 |
|---|---|---|---|---|
| 底图归因「© 高德地图(AutoNavi)」 | `app/src/map/compliance.ts` `AMAP_ATTRIBUTION` → `MapPanel` 右下角 `.map-attribution` 常驻悬浮（分屏/紧凑/全屏随地图走，`pointer-events:none` 不吃点击） | 当前工作台 + `/demo` | 随底图 | 已完成（P2-2） |
| 审图号 | `MAP_APPROVAL_CODE=null`（未核实不填号），界面与导出件统一显示「审图号待核实」 | 当前工作台 + `/demo` | — | 已完成（P2-2，单一常量） |
| 截图导出带归因与审图号状态 | 报告页 `.report-compliance`（`attributionLine()`）随 `<article class="sheet">` 进 html2pdf，打印同理 | 当前工作台 | — | 已完成（P2-2） |
| 派生指标标注（客流代理／竞品密度） | 图例末尾 `legend-note`：「客流与竞争为 1 km 代理圆派生值，非高德官方观测」 | 当前工作台 + `/demo` | — | 已完成（P2-2） |

## 八、数据通道

| 能力 | 落点 | 归属 | 数据态 | 缺口 | 优先级 |
|---|---|---|---|---|---|
| REST 地理编码 `geocode/geo` | `services/amap.ts` `maps_geo` → `collect.ts` `geoPoint()` | 当前工作台 | `realtime` | 无 | 已完成 |
| REST 周边检索 `place/around` | `maps_around_search` → `firstPoi()` / `poiCount()` / `poiSummaries()`；竞争计数走 `services/competition.ts` `countCompetitors()`（按 `page_num/page_size` 翻页、按 uid 去重） | 当前工作台 | `realtime` | 分页上限以官方文档为准：`page_size` 实测 25、`page_num` 上限未核实；上游忽略分页时按「重复页即停」降为下界（`truncated`）。REST 与 PlaceSearch 统一经 `normalizePoiList()` 成 `PoiFact` | 已完成（P0，2026-12-09） |
| POI 事实字段（分类码／标签／评分／人均／营业时间／电话／照片） | `services/poi-facts.ts` `sharedPoi()` → `PoiFact` / `toEvidencePoi()`；`EvidenceDrawer` 单条展开，`PoiSearchPanel` 行摘要 | 当前工作台 | `realtime` | `biz_ext` 脏值逐字段丢弃（不写 0）；照片取 3 张；字段只供下钻，不参与判定 | 已完成（P0，2026-12-09） |
| 数据源门禁（演示模式不发起实时检索） | `PoiSearchPanel` `dataMode` prop ← `store.dataMode`；demo 下禁用检索并说明原因，关键词与分页快照保留 | 当前工作台 | — | 门禁只挡 POI 检索；冻结结论本身仍由演示夹具提供 | 已完成（P0，2026-12-09） |
| 来源徽标（模式／来源／时间／代理／原因） | `components/SourceBadge.vue`，VerdictCard 结论卡内置；颜色+形状+文字三重编码，`role="status"` | 当前工作台 | 跟随证据 `dataMode` | `dominantMode()` 混口径取最弱一档，避免把冻结样例说成实时 | 已完成（P0，2026-12-09） |
| 图例行联动图层 | `map/legend.ts` `layerId` + `MapPanel` `onLegendItem()`：点行显隐对应 Loca 图层并 `emit('focus-layer')` | 当前工作台 + `/demo` | 跟随图层统计 | 无统计的图层行仍如实标缺口且不可点 | 已完成（P0，2026-12-09） |
| REST 步行 `direction/walking` | `maps_direction_walking` → `routeMetrics()` | 当前工作台 | `realtime` | 无 | 已完成 |
| REST 驾车（应急就医）`direction/driving` | `maps_direction_driving` → `drivingPath()`，`overlays.ts` 红色虚线 | 当前工作台 | `realtime` | 无 | 已完成 |
| REST 天气实况 / 行政区边界 | `maps_weather` / `maps_district_search` | 当前工作台 | `realtime` | 无 | 已完成 |
| REST 输入提示 `assistant/inputtips` | `maps_input_tips` → `services/discover.ts` `suggestPlaces()`/`parseTips()`；`PlaceSuggest.vue` 300 ms 防抖下拉 | 当前工作台 | `realtime`（失败不阻断，标 `degraded:'inputtips'`） | 纯分类提示无坐标，选中不产详情（设计如此） | 已实测（2026-12-09：5 条提示，含地址项） |
| REST 关键字检索 `place/text` | `maps_text_search` → `discover.ts` `discoverCandidates()`（分类 Tab 用 keyword+typecode） | 当前工作台 | 同上（标 `degraded:'text-search'`） | 无 | 已实测（2026-12-09：茶饮 Tab 命中 89 个点位，首屏 20 条） |
| REST POI 详情 `place/detail` | `maps_place_detail` → 选中提示词置顶（按 uid 去重） | 当前工作台 | `realtime` | 空详情显示「无详情」不补字段 | 已实测（2026-12-09：星巴克 24 品店置顶，评分/人均/营业时间齐全） |
| REST 距离矩阵 `distance` | `maps_distance`（type 只接受 1/3）→ `services/access.ts` `parseStraightDistance()`；可达步骤附加 `proxy:true` 直线距离证据 + `detourRatio()` | 当前工作台 | `realtime`（失败只写 note，不改步行阈值） | 直线距离是道路距离代理，不进硬门槛 | 已实测（2026-12-09：`/v3/distance` 进采集链路，status=1） |
| REST 逆地理 `geocode/regeo` | `maps_regeocode`（extensions=all）→ `collect.ts` `aoiOf()` 取 `aois[0]` 名称/类型作商圈附加证据 | 当前工作台 | `realtime`（空/失败写 `regeoEmpty`/`regeoNote`） | AOI 只作附加证据，行政区边界仍是首条 | 已实测（2026-12-09：`aois` 返回 3 项，进商圈步骤） |
| REST 多边形检索 `place/polygon` | `maps_polygon_search` 端点已实现；`tradePolygon` 任务入口未接（无输入不发请求） | 当前工作台 | — | 无多边形输入时不调用，避免死代码与空请求 | 端点已实测（2026-12-09：25 条）；任务入口待接 |

## 九、调试入口

| 入口 | 现状 | 归属 | 缺口 | 优先级 |
|---|---|---|---|---|
| `?ma_debug` → `window.__MA` | `app/src/debug.ts` `installDebug()`：输出能力五槽快照与最近写入，**不含 Key 明文** | 当前工作台 + `/demo` | 无 | 已完成（P0-1） |
| `?ge_debug` → `window.__GE` | `app/src/debug.ts` + `MapPanel.vue` 只读探针：镜头、图层统计（`loca-layers` 事件）、像素拾取 | 当前工作台 + `/demo` | 无 | 已完成（P1-1） |
| `window.__earthI18n.selfTest()` | legacy 专属调试口 | legacy | 主链路**不新建**（执行文档第 3 节明令） | 不做 |

## 十、台账迁移规则

1. 某能力真正进入 `app/src` 并被 `/workbench/` 或 `/demo` 调用后，把「归属」从 `未使用/legacy` 改为 `当前工作台`，并在「落点」写文件+函数名；**同一 WI 内完成迁移**，不允许代码先行、台账滞后。
2. 只有被官方文档或官方示例核实过的类名/参数才能从「未使用」迁出；LOCA 的点/线/面/轨迹/柱状层以 `work/AMAP-LOCA-API-CHECK.md` 的核实结果为准，核实未通过则保持「未使用」并留 TODO（P1-0）。
3. 数据态只对**有数据的能力**填写；`unreachable` 能力不填任何数据态字段，避免被读成"有数据但失败"。

## 十一、复核方式

```bash
# 台账文档本身是否可达（索引链接）
node work/check-doc-index.mjs
# 归属事实的代码锚点是否存在（人工核对，登记的是文件+函数名）
# 构建与数据一致性
node work/check-build.mjs && node work/extract-demo-data.mjs --check
```
