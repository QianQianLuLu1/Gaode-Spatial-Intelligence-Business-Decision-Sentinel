# 高德能力补充清单（AMAP-CAPABILITY-ADDENDUM）

> 第三阶段「高德 3D 商业视图」实际调用登记。**只登记真正接进代码的能力**，未实际调用的单列「仅声明」，
> 供形式 B「能力清单」与作品方案文档引用。与 `work/AMAP-SKILLS.md`（阶段零 Skill 声明）、
> `work/AMAP-CLI-NOTES.md`（阶段零 CLI 记录）互补，不覆盖二者。
>
> 登记日期：2026-12-01　适用版本：`earth-showroom` 0.0.1

## 1. 实现依据（已逐份读完的官方示例）

安装目录：`skills/@lbs-amap/amap-jsapi-skill`（ClawHub `lbs-amap/amap-jsapi-skill`），本轮读取：

- `SKILL.md`（技能根目录）　`references/security.md`　`references/map-init.md`　`references/view-control.md`
- `references/layers.md`　`references/custom-layers.md`　`references/marker.md`　`references/vector-graphics.md`
- `references/info-window.md`　`references/events.md`　`references/geocoder.md`　`references/routing.md`　`references/search.md`
- `references/api/map.md`（Map 选项含 `viewMode` / `pitch` / `rotation` / `showLabel` / `features` / `terrain` 的证据）

关键契约（据 `map-init.md` / `security.md`）：3D 地图基于 WebGL，`viewMode:'3D'`；加载走
`AMapLoader.load({ key, version:'2.0', plugins })` 并在 `.then(AMap => …)` 内建 Map；`window._AMapSecurityConfig`
必须在 JSAPI 脚本加载前设置；2021-12-02 后申请的 Web端 Key 必须配安全密钥；生产推荐 `serviceHost` 代理，
`/_AMapService/` 前缀固定不可改，服务端追加 `jscode`。

## 2. 实际调用的能力与调用位置

> 行号为 2026-12-02 快照；函数名与路由名是稳定锚点，行号漂移以函数名为准。

| 能力 | 官方接口 / 参数 | 调用位置 | 默认态 |
|---|---|---|---|
| JSAPI 加载器注入 | `loader.js` → `window.AMapLoader` | `index.html` `amap3dLoadLoader()` | 关（随开关） |
| 加载与初始化 | `AMapLoader.load({ key, version:'2.0', plugins })` | `index.html` `amap3dEnable()` | 关 |
| 三维地图实例 | `new AMap.Map(div, { viewMode:'3D', zoom, center, pitch, rotation, showLabel, features, mapStyle })` | `index.html` `amap3dEnable()` | 关 |
| 控件 | `AMap.Scale` / `AMap.ToolBar` / `AMap.ControlBar` + `map.addControl` | `index.html` `amap3dEnable()` | 随视图 |
| 视角操作 | `setPitch`(0–83) / `setRotation`(0–360) / `setZoomAndCenter` / `getZoom` / `getCenter` | `index.html` 俯仰滑杆、`amap3dSharePayload()`、`amap3dShareApply()` | 随视图 |
| 标准底图 | `new AMap.TileLayer()` | `index.html` `amap3dBuildLayer()` | 开启（视图内默认图层） |
| 卫星影像 | `new AMap.TileLayer.Satellite()` | 同上 | 关 |
| 路网 | `new AMap.TileLayer.RoadNet()` | 同上 | 关 |
| 3D 楼块 | `new AMap.Buildings({ zooms, zIndex, heightFactor })` | 同上 | 关 |
| 实时路况 | `new AMap.TileLayer.Traffic({ zIndex, autoRefresh, interval })` | 同上 | 关 |
| 热力图 | 插件 `AMap.HeatMap`（`AMapLoader.load` plugins 显式声明 + `AMap.plugin` 回调就绪）→ `new AMap.HeatMap(map, { radius, opacity, zooms, zIndex, 3d })` → `setDataSet({ data, max })` | `index.html` `amap3dHeatLayer()` | 关 |
| 点覆盖物 | `new AMap.Marker({ position, title, anchor })` + `map.add/remove` | `index.html` `amap3dMarkers()` | 随视图 |
| 图层增删查 | `map.add` / `map.remove` / `map.clearMap` / `layer.setMap` | `index.html` `amap3dLayerToggle()`、`amap3dDispose()` | 随视图 |
| 生命周期 | `map.destroy()` | `index.html` `amap3dDispose()` | 退出时 |
| GLCustomLayer（Three.js 叠加） | `new AMap.GLCustomLayer({ zIndex, zooms, init, render })` + `customCoords.lngLatsToCoords` / `setCenter` / `getCameraParams` + `renderer.resetState()` | `index.html` `amap3dToggleGlcustom()` | **关**（实验增强，需显式开启 `earth.amap_glcustom`） |
| serviceHost 代理 | `/_AMapService/*` → `https://restapi.amap.com/*`（白名单 `/v3|v4/<段>`，服务端追加 `jscode`） | `serve.mjs` `handleAmapServiceRoute()` | 常驻路由，未配置密钥时 501 |
| 样式 JSON 代理 | `/_AMapStyles` → `https://webapi.amap.com/v4/map/styles` | `serve.mjs` `handleAmapStyleRoute()` | 路由常驻可用；**前端默认不发起**（页面用 `mapStyle:'amap://styles/dark'`，其余后端请求经 serviceHost） |
| 运行期配置注入 | `window._AMapSecurityConfig = { serviceHost }` + `window.__GE_AMAP_JSAPI__` | `serve.mjs` `amapJsapiConfigScript()`（仅 `/` 与 `/index.html`） | 仅 HTTP 主版本、非离线时 `enabled=true` |
| 状态位 | `/api/health.jsapi`（configured / security_code_configured / enabled / mode / service_host / security_code:'server-only'） | `serve.mjs` `amapJsapiHealth()` | 常驻 |
| 坐标转换 | `coord.mjs` `wgs84ToGcj02` / `gcj02ToWgs84`（阶段一统一入口，动态 import） | `index.html` `amap3dCities()`（入口归一 `lon/lat → lng/lat`）、`amap3dMarkers()`、`amap3dSharePayload()`、`amap3dShareApply()` | 随视图 |
| 视图互斥与布局 | `[data-amap3d="on"]` 隐藏主舞台 HUD / 城市展签面板（后者 z-index 10 高于 3D 舞台 5，会压住图层面板） | `index.html` CSS 段（接 `data-ge="on"` 同规） | 随视图 |
| 容器尺寸兜底 | `AMap.Map` 选项 `resizeEnable:true` + 建图前等容器非零尺寸 | `index.html` `amap3dWaitSize()`、`amap3dEnable()` | 随视图（boot 恢复时防 NaN） |
| MCP 数据通道 | `/api/amap/status` / `/api/amap/tools` / `/api/amap/maps_weather`（阶段一既有，四态口径） | `serve.mjs` 阶段一代理；前端 `probeAmapStatus()` | 常驻，不依赖本阶段开关 |
| 证据弹窗 | `new AMap.InfoWindow({ offset })` + `setContent` / `open` | `index.html` `amap3dBuildOv()`（L5921）、`amap3dOpenInfo()`、`amap3dInfoHtml()` | 随视图（点覆盖物时） |
| 行政区边界 | `new AMap.DistrictSearch({ level:'city', subdistrict:0, extensions:'all' })` | `index.html` `amap3dEnrichBundle()`（L6242） | 随视图（仅中国境内） |
| 关键词 POI（JSAPI 侧） | `new AMap.PlaceSearch({ city, citylimit, pageSize, extensions })` + `searchNearBy` | `index.html` `amap3dEnrichBundle()`（L6263） | 随视图 |
| 步行路径（JSAPI 侧） | `new AMap.Walking({ hideMarkers:true })` + `search` + `steps[].path` | `index.html` `amap3dEnrichBundle()`（L6284） | 随视图（有锚点且有点位时） |
| 矢量图形 | `new AMap.Polygon` / `new AMap.Circle` / `new AMap.Polyline` | `index.html` `amap3dBuildOv()`（L5976 / L5993 / L6010） | 随视图（边界、半径、路径） |
| 避让标注 | `new AMap.LabelsLayer({ collision:true })` + `new AMap.LabelMarker` | `index.html` `amap3dShouldLabel()`、`amap3dBuildOv()`（L5939 / L5942） | 仅在点数 >200 时启用（当前未触发） |

## 3. 仅声明、未调用（不得冒充已调用）

> 2026-12-02 第 7 阶段复核修订：本表原按第 5 阶段状态编写，把 `InfoWindow` / `PlaceSearch` /
> `Polygon|Circle|Polyline` / `LabelMarker` / `Walking` / `DistrictSearch` 记为「未调用」；第 6 阶段
> 3D 覆盖物落地后这些已**实际接入**，现移至 §2 调用表（行号见 `work/CONTEST-CAPABILITY-LIST.md` §1.1）。
> 下表只保留复核后仍未调用的项。

| 能力 | 状态 |
|---|---|
| `terrain: true`（3D 地形图，需 v2.1Beta） | **未启用**，仅文档标注为可选 |
| `AMap.convertFrom()`（GPS/其他坐标转高德） | **未调用**：本项目各坐标源均为 WGS84 自有数据，统一走 `coord.mjs`；保留为后续外部坐标源的入口 |
| `AMap.Geocoder` 地理编码插件 | **未调用**：地理编码/逆地理一律走 MCP `maps_geo` / `maps_regeocode` |
| `AMap.Driving` / `AMap.Transfer` / `AMap.Riding` | `Driving` **已调用**（应急就医路线，2026-12-05 在线实测通过，见 §2 与 `work/driving-evidence-2026-12-05/`）；`Transfer` / `Riding` 仍未调用，公交与骑行事实走 MCP `maps_direction_*` |
| Loca 数据可视化 / AMapUI 组件库 / 独立 3D 热力产品 | **未调用** |
| `amap-cli-skill`（CLI 工具链） | 阶段零登记为 Skill 能力；运行时指令样板来自该技能，Web 端不执行其代码 |
| `@amap-lbs/amap-gui`（桌面容器） | 已接入 `serve.mjs` 转发与双屏面板（见 §2「CLI / GUI」），容器本身由使用者在终端启动 |

## 4. 边界与不承诺

- 本清单只表示「代码里确实调用了这些官方接口」，**不代表**已获审图、已获条款商用授权、已核定配额；
  审图号未核实（见 `MAP-COMPLIANCE-NOTES.md` 第九节），配额与条款以控制台为准（见 `DATA_SOURCES.md`）。
- 3D 视图仅 HTTP 主版本可用；`--offline` / `GE_OFFLINE=1` / `?offline=1` 不加载在线底图；
  `file://` 单文件预览版完全不注入配置块、不内联加载器，开关置灰禁用，零 HTTP/HTTPS 外联。
- 点位密度热力图使用项目自有城市坐标（权重恒为 1），语义是「点位密度」，**不是**气候风险强度。

## 5. 与官方示例的差异（实测记录，非编造接口）

| 项 | 官方示例写法 | 本项目实测写法 | 依据 |
|---|---|---|---|
| 热力图构造 | `new AMap.Heatmap({ map: map })`（`references/api/layers-custom.md` L41） | `AMap.plugin(['AMap.HeatMap'])` 就绪后 `new AMap.HeatMap(map, opts)`；`AMap.Heatmap` 分支保留但需 `setDataSet` 能力探测 | 浏览器实测：本版构建里 `AMap.Heatmap` 原型只有 `constructor`（无 `setDataSet`），`AMap.HeatMap` 原型含 `setOptions/setDataSet` 等；`{map}` 单参形式调用 `AMap.HeatMap` 会抛 `this.getMap(...).getContainer is not a function` |
| 容器尺寸 | 未提及 | 建图前 `amap3dWaitSize()` 等非零尺寸 + `resizeEnable:true` | boot 阶段恢复 3D 时容器为 0×0，实测报 `Invalid Object: Pixel/LngLat(NaN, NaN)` |

热力图插件缺失时的兜底：`setDataSet` 不可用时给出可读提示（`amap3d.heatUnavailable`），不抛出未捕获异常。
GLCustomLayer 叠加为实验增强，代码路径用 `try/catch` 隔离（失败只提示、不阻断底图）；**尚未取得可复现的浏览器证据**，
默认关，报告如实标注为「待稳定环境复验」。

图层状态持久化：`earth.amap_jsapi_3d` / `earth.amap_glcustom` 仅记录偏好；`#ge_share=` 3D 载荷另行记录 `z/p/l/r` 与 WGS84 中心。
