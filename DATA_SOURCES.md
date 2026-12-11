# DATA_SOURCES.md — 数据源合规台账

> 维护约定：任何新增数据源接入前，先在本表登记（官方 URL / 许可证或条款 / 密钥要求 / 归因文案）再写代码；归因文案指 UI credit 区实际展示的字符串（`ge-credit-extra` 或 Cesium credit）。
> 各源保留原核实日期；核实日期表示该源当时的接入依据，不代表重新审计全部许可。当前实现与可复现校验入口以 [AGENTS.md](AGENTS.md) 和项目脚本为准。
> 主版本地球底图的中国要素由阿里云 DataV GeoAtlas 官方行政区划口径重建，其余国家维持 Natural Earth 110m；逐源证据见 [MAP-COMPLIANCE-NOTES.md](MAP-COMPLIANCE-NOTES.md)。
> 数据源许可边界与待人工核实事项见 [LICENSE-NOTES.md](LICENSE-NOTES.md)。

## 零、当前产品实际数据源（2026-12-08）

> 当前交付是统一入口 `/workbench/`（含 `?mode=demo` 演示模式，`app/` 构建产物）。下表是它真正消费的源；第一至第十一节原是旧页 `legacy/` 的台账，旧页已于 2026-12-09 删除，这些小节只作合规留档，不描述当前链路。

| 数据源 | 入口 | 许可 / 归因 | 密钥 | 数据态 |
|---|---|---|---|---|
| 高德 Web 服务 REST（`restapi.amap.com/v3`） | `app/src/services/amap.ts`：`geocode/geo`、`place/around`、`direction/walking`、`direction/driving`、`weather`、`district` | 高德开放平台服务条款；界面不重复署名，底图归因统一由 `app/src/map/compliance.ts` 提供 | 使用者自填 Web 服务 Key（本机 `localStorage`） | 成功一律 `realtime`；失败 `unreachable` 且不带数据 |
| 高德 JS API 2.0 + LOCA 2.0 | `app/src/map/loader.ts`、`map.ts`、`loca-evidence.ts` | 高德开放平台服务条款；常驻「© 高德地图(AutoNavi)」，审图号未核实 | JSAPI Key + 安全密钥（`securityJsCode`，本机 `localStorage`） | 能力灯 `basemap` / `loca` 槽 |
| Open-Meteo Forecast / Flood | `app/src/services/climate.ts`（浏览器直连） | CC BY 4.0，页脚常驻署名；Free 层仅非商用 | 无 | `realtime` / `unreachable` |
| 演示冻结数据 | `data/demo-source/geo.json`（176 要素）、`cities.json`、`cities-en.json` | 见第六节归档条目 | 无 | `frozen-sample`（保留 2026-12-03 采集时间） |
| 平台热度 / 评分 | 随高德 POI 返回 | 高德开放平台服务条款 | 同上 | 只登记 `observed`，不进入评分 |

当前产品**不使用**：Cesium 上帝视角及其卫星/发射/火线/公交/单车图层、NASA FIRMS 用户密钥、OpenAI 语音问答、LLM 多智能体、汇率（`/api/rates`）。这些原只存在于已删除的旧页与可选服务端通道。

## 一、展台核心（天气 / 汇率）· 旧页归档

| 数据源 | 官方 URL | 许可证 / 条款 | 免密钥 | 需注册 | 用途 | 归因文案 | 核实日期 |
|---|---|---|---|---|---|---|---|
| Open-Meteo Forecast API | https://open-meteo.com/ | https://open-meteo.com/en/pricing （数据 CC BY 4.0 须署名；**Free 层仅非商用**，商用须订阅 Standard 1M / Professional 5M / Enterprise 50M+ 次/月，含 99.9% SLA 与 customer-api 专用端点） | 非商用可免费；商用需订阅 | 商用需注册获取 API key（本项目当前未订阅） | 八城展签实时天气（`/api/weather`，本地代理与 Supabase Edge Function 共用 core）；中国全境 34 城展签同端点同 core，坐标由清单提供，34 城逐一录制冻结样例供离线回放 | 展签页脚 "天气 Open-Meteo（CC BY 4.0）"（屏显为全角括号，逐字符照抄） | 2026-12-05（许可口径按官方 pricing 页更正；2026-10-04 原登记"商用亦免费"作废） |
| ExchangeRate-API（open 端点） | https://www.exchangerate-api.com/ | open.er-api.com 免费端点，开放使用 | 是 | 否 | 汇率主源（`/api/rates`） | 展签汇率区标注数据来源 | 2026-10-04 |
| Frankfurter（ECB 参考汇率） | https://frankfurter.dev/ | 开源（源码 BSD-3）；数据 © European Central Bank | 是 | 否 | 汇率兜底源 | 展签汇率区标注数据来源 | 2026-10-04 |

### 中国全境 34 城清单（本项目整理，2026-12-01）

| 项 | 口径 | 来源 / 核实方式 |
|---|---|---|
| 城市范围 | 23 省省会 + 5 自治区首府 + 4 直辖市 + 香港、澳门 = 34 个省级行政中心；不扩展到地级市，不含境外首都（境外由「全球首都」板块负责） | 项目方确认口径；原实现为旧页内联 `data-china-cities`（旧页与 `work/locales-core.mjs` 已删除） |
| 省名 / 类型 | 23 省（含台湾省）+ 5 自治区 + 4 直辖市 + 2 特别行政区，共 34 个省级行政区；类型分省会 / 首府 / 直辖市 / 特别行政区 | 行政区划名称按公开通用写法，六语键 `china.provinces.*`、`china.kind.*` |
| 坐标 | 城市中心／市级行政中心常用公开值，WGS-84，保留 4 位小数；与既有八城同一精度量级，**仅用于球面点位展示，非测绘成果** | 2026-12-01 用 Open-Meteo Geocoding（GeoNames 派生）逐城交叉核对：34 城全部落在同城市域内，最大偏差 0.1466°（海口经度，GeoNames 点为城市东缘），无跨市/跨省错位。Wikipedia / OSM Nominatim 在本机网络不可达，未能二次核对（见未决项） |
| `adcode` | 占位字段，统一 `null`，前端不消费；接入高德行政区划时再按权威来源补齐 | 未编造编号；`readChinaCities()` 允许 null、拒绝非 6 位非空值 |
| 本币 | 31 城 CNY；香港 HKD；澳门 MOP；台北 TWD（当地流通货币，汇率经既有 `/api/rates` CNY 基准表换算） | 与展签既有「本币即基准时不额外换算」逻辑一致 |
| 底图与边界 | 沿用主版本底图：中国要素来自 DataV GeoAtlas，其他为 Natural Earth；本板块只新增点位，不改界线、不加瓦片 | 见 [MAP-COMPLIANCE-NOTES.md](MAP-COMPLIANCE-NOTES.md) 第十节 |

## 二、上帝视角 · 零密钥图层

| 数据源 | 官方 URL | 许可证 / 条款 | 免密钥 | 需注册 | 用途 | 归因文案 | 核实日期 |
|---|---|---|---|---|---|---|---|
| CelesTrak GP/TLE | https://celestrak.org/ | 站点使用条款（数据免费公开，批量请求需 UA 自报身份） | 是 | 否 | 卫星图层（六组 TLE + starlink 选装），SGP4 浏览器递推 | 底图 credit 区随 Cesium 显示 | 2026-10-04 |
| Launch Library 2（The Space Devs） | https://thespacedevs.com/llapi | 数据 CC BY-SA 4.0（多方引用口径，以官方 FAQ 为准）；匿名 15 req/h 限速，本地代理 15min 缓存 + 限速兜底 | 是 | 否 | 火箭发射层（即将发射，按状态着色，`/api/launches`） | `Launches: Launch Library 2 / The Space Devs (CC BY-SA 4.0)`（`ge-credit-extra` 随层开关出现/移除） | 2026-10-06 |
| USGS Earthquakes Feed | https://earthquake.usgs.gov/ | 美国政府公有领域（public domain） | 是 | 否 | 地震图层（全天摘要 GeoJSON） | —（公有领域，无强制署名） | 2026-10-04 |
| NOAA NHC CurrentStorms | https://www.nhc.noaa.gov/ | 美国政府公有领域 | 是 | 否 | 气旋图层（活跃风暴点位/移动矢量） | — | 2026-10-04 |
| NOAA nowCOAST WMS | https://nowcoast.noaa.gov/ | 美国政府公有领域 | 是 | 否 | 气旋官方预报轨迹与锥形预报叠加、气象雷达反射率叠加（浏览器直连） | — | 2026-10-04 |
| NASA GIBS WMS | https://worldview.earthdata.nasa.gov/ （Worldview 浏览入口；页面实际请求 `https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi`） | NASA 开放数据（公有领域） | 是 | 否 | 近期卫星影像层（VIIRS NOAA-21 每日真彩，日期控件最近 7 天） | `NASA EOSDIS GIBS`（imagery provider credit） | 2026-12-01 |
| NIFC WFIGS 当前过火周界 | https://data-nifc.opendata.arcgis.com/ | 美国政府开放数据 | 是 | 否 | 火线周界层（美国境内，ArcGIS FeatureServer 视野懒加载；实际端点 services3.arcgis.com，同一数据集） | —（政府开放数据） | 2026-10-04 |
| OSRM on FOSSGIS | https://fossgis.de/ （服务由 FOSSGIS e.V. 运营；API 实际端点 routing.openstreetmap.de） | 实例使用政策（≤1 req/s）；底层数据 ODbL 1.0 | 是 | 否 | 导航路线层（car/bike/foot 三方式，本地代理节流 + 缓存） | 路线信息条标注 `路线数据 © OpenStreetMap 贡献者（ODbL 1.0）/ FOSSGIS` | 2026-10-04 |
| Open-Meteo Forecast（风场网格） | https://open-meteo.com/ | CC BY 4.0 | 是 | 否 | 风场粒子层（7×7 视野网格 10m 风，浏览器直连批量请求） | `Wind: Open-Meteo (CC BY 4.0)`（`ge-credit-extra` 随层开关） | 2026-10-04 |

## 三、上帝视角 · OSM/ODbL 派生数据（署名不可移除）

| 数据源 | 官方 URL | 许可证 / 条款 | 免密钥 | 需注册 | 用途 | 归因文案 | 核实日期 |
|---|---|---|---|---|---|---|---|
| OpenStreetMap（ODbL 1.0） | https://www.openstreetmap.org/copyright | ODbL 1.0（https://opendatacommons.org/licenses/odbl/1-0/） | 是 | 否 | 数据中心层（快照内 4,351 处；NDJSON 为 pinned 快照，实际取自 gods-eye-view 仓库 `aa16b7c3` 的 jsDelivr 路径，不是 OSM API 直连） | 点位详情 `· OpenStreetMap（ODbL 1.0）` | 2026-12-01 |
| OpenInfra Map / OSM 派生大坝 | https://openinframap.org/ | ODbL 1.0（派生自 OSM） | 是 | 否 | 大坝层（快照内 704 处；GeoJSON 同样寄存于 gods-eye-view 仓库 `aa16b7c3`，经 jsDelivr 获取；点数以快照为准） | 点位详情 `· OpenInfra Map / OpenStreetMap（ODbL 1.0）` | 2026-12-01 |

## 四、上帝视角 · 政府开放交通数据

| 数据源 | 官方 URL | 许可证 / 条款 | 免密钥 | 需注册 | 用途 | 归因文案 | 核实日期 |
|---|---|---|---|---|---|---|---|
| MBTA GTFS-RT（波士顿） | https://www.mbta.com/developer | 政府开放数据 | 是 | 否（Entur 要求自报 `ET-Client-Name`，代理以同名请求头 `earth-exhibit-local` 发送，与图层通用 UA 分列） | 公共交通层 · 7 城 `.pb` 车辆位置透传 | `GTFS-RT: MBTA · CapMetro · Metro Transit · HSL · OVapi · Entur · TransLink (CC0 / CC BY 4.0 / Apache-2.0)`（`ge-credit-extra` 随层开关） | 2026-10-04 |
| CapMetro GTFS-RT（奥斯汀） | https://www.capmetro.org/ （官方站点；实际取数端点为 `data.texas.gov` 上的公开数据集） | 政府开放数据 | 是 | 否 | 同上 | 同上 | 2026-12-01 |
| Metro Transit GTFS-RT（明尼阿波利斯） | https://www.metrotransit.org/developers | 政府开放数据 | 是 | 否 | 同上 | 同上 | 2026-10-04 |
| HSL GTFS-RT（赫尔辛基） | https://www.hsl.fi/en/hsl-journey-planner-developers | 政府开放数据（CC BY 4.0 口径） | 是 | 否 | 同上 | 同上 | 2026-10-04 |
| OVapi GTFS-RT（荷兰） | https://gtfs.ovapi.nl/ | 开放数据 | 是 | 否 | 同上 | 同上 | 2026-10-04 |
| Entur GTFS-RT（挪威） | https://developer.entur.org/ （官方站点；实际端点 `https://api.entur.io/realtime/v1/gtfs-rt/vehicle-positions`） | 开放数据（要求 `ET-Client-Name` 自报） | 是 | 否 | 同上 | 同上 | 2026-12-01 |
| TransLink GTFS-RT（昆士兰） | https://gtfsrt.api.translink.com.au/ | 政府开放数据 | 是 | 否 | 同上 | 同上 | 2026-10-04 |
| Blue Bikes GBFS（波士顿） | https://gbfs.bluebikes.com/gbfs/gbfs.json | GBFS 开放数据 | 是 | 否 | 共享单车层（gbfs.json 自动发现 + 站点信息/状态合并） | `GBFS: Blue Bikes (Lyft) · BIKETOWN (Lyft)`（`ge-credit-extra` 随层开关） | 2026-10-04 |
| BIKETOWN GBFS（波特兰） | https://gbfs.biketownpdx.com/gbfs/gbfs.json | GBFS 开放数据 | 是 | 否 | 同上 | 同上 | 2026-10-04 |

## 五、密钥图层（密钥仅由用户浏览器持有）

| 数据源 | 官方 URL | 许可证 / 条款 | 免密钥 | 需注册 | 用途 | 归因文案 | 核实日期 |
|---|---|---|---|---|---|---|---|
| NASA FIRMS（VIIRS SNPP 活跃火灾 + MAP_KEY 配额） | https://firms.modaps.eosdis.nasa.gov/api/area/ | NASA 开放数据；MAP_KEY 免费申请、限速 | 否（MAP_KEY 10–30 位数字，保存即经 `/api/firms/status` 校验） | 是（邮箱自助注册即得） | 活跃火灾层（bbox area CSV，视野懒加载） | —（NASA 开放数据） | 2026-10-04 |
| OpenAI Realtime API（语音问答） | https://platform.openai.com/docs/guides/realtime （文档入口；实际调用域为 `api.openai.com`：`/v1/realtime/client_secrets` 由 `serve.mjs` 代理换取临时令牌，`/v1/realtime/calls` 由浏览器直连；语音模型受服务端白名单约束） | OpenAI 商业服务条款 | 否（sk- 密钥，经 `/api/voice/token` 换短期临时令牌后 WebRTC 直连） | 是（用户自有账号；密钥仅经 x-ge-key 发往本机代理） | 面板"语音问答"（`GE_VOICE_TOOLS` 注册 21 个工具） | —（服务条款随账号） | 2026-12-01 |

## 六、底图与代码依赖

| 数据源 | 官方 URL | 许可证 / 条款 | 免密钥 | 需注册 | 用途 | 归因文案 | 核实日期 |
|---|---|---|---|---|---|---|---|
| 自然资源部标准地图服务网（合规基准） | http://bzdt.ch.mnr.gov.cn | 官方标准地图发布渠道（地图管理条例） | 是 | 否 | 旧页三维地球底图的唯一合规基准来源：中国边界（含台湾省、藏南、南海诸岛、钓鱼岛、港澳）依据其官方标准地图口径整理核对；审图号待人工核实后补录 | 地理数据装载处的来源注记（只记数据集名，不含 URL）+ MAP-COMPLIANCE-NOTES.md 与本台账留档 | 2026-12-01 |
| 浙江省标准地图服务平台（合规基准） | https://zhejiang.tianditu.gov.cn/standard | 浙江省自然资源主管部门官方标准地图发布渠道 | 是 | 否 | 同上（省级合规基准登记；本项目无浙江省级地图产出，登记备查） | 同上 | 2026-10-08 |
| Natural Earth 110m Admin-0 | https://www.naturalearthdata.com/ | 公有领域（public domain） | 是 | 否 | 旧页三维地球陆地网格与海岸/国界轮廓（旧页 `data-geo` 合计 176 个要素，含中国单一要素，即除中国外 175 个要素）；当前演示底图为同一口径导出的 `data/demo-source/geo.json` | —（公有领域免强制署名；来源只写在地理数据装载注记与本台账） | 2026-12-01 |
| DataV GeoAtlas areas_v3（官方行政区划数据衍生） | https://geo.datav.aliyun.com/areas_v3/bound/100000.json | 阿里云 DataV 托管的官方行政区划数据衍生集（中国边界口径含台湾省、藏南、南海诸岛、钓鱼岛、港澳） | 是 | 否 | 中国要素替换源（历史上经已删除的 `work/legacy/fix-china-boundary.mjs` 合规断言后内联，含台湾并入、藏南入华、印度剔藏南、南海诸岛/钓鱼岛补全） | 地理数据装载注记记明 DataV GeoAtlas areas_v3（无 URL；审图号待人工核实） | 2026-12-01 |
| Esri World Imagery | https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9 （条目页；实际瓦片端点 `server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}`） | Esri Master Agreement（零密钥影像底图口径，禁止遮盖 credit） | 是 | 否 | 上帝视角 Cesium 影像底图（不使用 Cesium ion；影像无行政界线与注记） | Cesium credit 容器屏显 Esri 署名（不可移除） | 2026-12-01 |
| Three.js 0.185.0（本地 vendor 主路径 / jsDelivr 回退镜像） | https://threejs.org/ | MIT | 是 | 否 | Three.js 舞台渲染（`import('three')` importmap 锁定版本，本地 `vendor/three/0.185.0/` 为主路径） | —（MIT 免强制署名，importmap 版本锁定即来源声明） | 2026-10-04 |
| Cesium 1.124.0 | https://cesium.com/platform/cesiumjs/ | Apache-2.0 | 是 | 否 | 上帝视角影像地球引擎（本地 vendor `vendor/cesium/1.124.0/` 懒加载，jsDelivr 仅回退） | Cesium credit 容器屏显 | 2026-10-04 |
| satellite.js 6.0.2 | https://github.com/shashwatak/satellite-js | MIT | 是 | 否 | SGP4 递推 / 过境预报 | — | 2026-10-04 |
| pbf 3.3.0 | https://github.com/mapbox/pbf | MIT（Mapbox） | 是 | 否 | GTFS-RT `.pb` 浏览器端解码 | — | 2026-10-04 |
| i18next 27.2.7 | https://www.i18next.com/ | MIT | 是 | 否 | 六语言资源初始化、回退与插值；UMD 本地路径 `vendor/i18next/27.2.7/i18next.min.js`，许可证随附于 `vendor/i18next/27.2.7/LICENSE` | 随本地依赖保留版本与 MIT 许可证文件 | 2026-11-27 |
| jsDelivr CDN | https://www.jsdelivr.com/ | CDN 服务条款 | 是 | 否 | 数据中心/大坝 pinned 快照的分发网络（快照寄存于 gods-eye-view 仓库）、本地库的同版本 CDN 回退镜像（主路径为 `vendor/`） | — | 2026-12-01 |
| npm registry / npmmirror（构建期） | https://registry.npmjs.org/ ；兜底镜像 https://registry.npmmirror.com/ | npm 使用条款；包体仍按各自开源许可 | 是 | 否 | `work/fetch-vendor.mjs` 构建期解出 Cesium、i18next tarball 落地 `vendor/`；校验 registry SRI 与 tarball SHA-256 | 随 `vendor/VENDORS.md` 与 `vendor/vendor-lock.json` 记录 | 2026-12-01 |
| gods-eye-view（上游项目） | https://github.com/bilawalsidhu/gods-eye-view （pin `aa16b7c3` / v0.2.1） | MIT License © Bilal Sidhu | 是 | 否 | 上帝视角核心逻辑移植来源 | `serve.mjs` 代理区段署名注释（不可移除）与本台账；原旧页 GE 区段署名随旧页删除 | 2026-10-04 |

## 七、气候风险数据工具箱（/api/climate/*）

> 工具箱为后端代理，归因文案经统一风险契约的 `sources[]` 字段随响应下发，前端接入时须屏显。
> 密钥类源（NASA FIRMS / WAQI）密钥仅由服务端环境变量持有（`CLIMATE_FIRMS_MAP_KEY` / `CLIMATE_WAQI_TOKEN`，经 serve.mjs 的 .env 加载器注入），不提供"用户自行填 key"的绕过入口；未配置时对应子源整体跳过，路由仍可用。
> 上游不可达统一返回 `source_unreachable`（"数据源当前不可达"）语义，无假数据；stale 缓存兜底仅在 2×TTL 内且显式标注 `stale:true`。

| 数据源 | 官方 URL | 许可证 / 条款 | 免密钥 | 需注册 | 用途 | 归因文案 | 核实日期 |
|---|---|---|---|---|---|---|---|
| Open-Meteo Forecast | https://open-meteo.com/ | CC BY 4.0 | 是 | 否 | 极端温度工具主源（当前温 + 今日最高/最低，`/api/climate/heat`） | 契约 `sources[]` 下发 | 2026-10-05 |
| 7Timer!（civillight） | https://www.7timer.info/ | CSP 开放使用（基于 NOAA GFS），南京信息工程大学托管 | 是 | 否 | 极端温度工具备源（中国境内可达，仅日最高/最低温，精度降级已在 threshold 标注） | 契约 `sources[]` 下发 | 2026-10-05 |
| Open-Meteo Air Quality | https://open-meteo.com/en/docs/air-quality-api | CC BY 4.0 | 是 | 否 | 空气质量工具主源（完整 24 小时 PM2.5 均值及样本数；PM10/O₃/US AQI，`/api/climate/air`） | 契约 `sources[]` 下发 | 2026-10-05 |
| WAQI（World Air Quality Index） | https://aqicn.org/api/ | WAQI 条款（免费 token、需归因） | 否（token） | 是（自助申请，面向公众无歧视开放） | 空气质量工具备源（污染物字段为 US AQI 指数，不是浓度；token 仅服务端 env 持有） | 契约 `sources[]` 下发 | 2026-10-05 |
| Open-Meteo Flood（GloFAS） | https://open-meteo.com/en/docs/flood-api | CC BY 4.0（GloFAS © European Commission JRC） | 是 | 否 | 洪涝工具单源（流量预报与集合预报中位数；缺少分级基线时不评级，`/api/climate/flood`；无等价公开备源，已在此注明） | 契约 `sources[]` 下发 | 2026-10-05 |
| NOAA NHC CurrentStorms | https://www.nhc.noaa.gov/ | 美国政府公有领域 | 是 | 否 | 气旋工具源一（大西洋/东中太平洋，`/api/climate/cyclones`） | 契约 `sources[]` 下发 | 2026-10-05 |
| 中央气象台台风网 | https://typhoon.nmc.cn/ | 中国气象局公开服务数据（官方面向公众发布） | 是 | 否 | 气旋工具源二（西太平洋/东亚，中国侧补充；JSONP 公开端点，官方数据展示用途并注明归因） | 契约 `sources[]` 下发（归因：中央气象台 typhoon.nmc.cn） | 2026-10-05 |
| USGS Earthquake Catalog（FDSN Web Service） | https://earthquake.usgs.gov/fdsnws/ | 美国政府公有领域 | 是 | 否 | 地震工具（radius/starttime/minmagnitude=2.5 事件查询，`/api/climate/earthquakes`） | 契约 `sources[]` 下发 | 2026-10-05 |
| NIFC WFIGS 当前过火周界 | https://data-nifc.opendata.arcgis.com/ | 美国政府开放数据 | 是 | 否 | 野火工具主源（美国境内周界，`/api/climate/wildfire`） | 契约 `sources[]` 下发 | 2026-10-05 |
| NASA FIRMS（VIIRS SNPP 热点） | https://firms.modaps.eosdis.nasa.gov/api/area/ | NASA 开放数据（MAP_KEY 免费申请、限速） | 否（MAP_KEY） | 是（邮箱自助申请即得） | 野火工具热点子源（**密钥仅服务端 env 持有**，与上帝视角图层"用户浏览器持有"通道相互独立） | 契约 `sources[]` 下发 | 2026-10-05 |
| GDACS 全球灾害事件 | https://www.gdacs.org/ | 欧盟 JRC / 联合国开放数据（GDACS 由 JRC 与联合国 WFP 共同运营；契约文案与屏显归因为"欧盟 JRC / 联合国开放数据"，要求署名 "European Union, GDACS"） | 是 | 否（高频可注册 key，本项目未用） | 灾害事件聚合工具（EQ/TC/FL/WF/DR/VO 六类并发合并，`/api/climate/disasters`；alertlevel 直接采信官方） | 契约 `sources[]` 下发（European Union, GDACS） | 2026-12-01 |
| World Bank Open Data API | https://api.worldbank.org/v2/ | CC BY 4.0 | 是 | 否 | SDG 指标快照主源（构建期下载 8 指标、中文国名与各国记录，`work/fetch-climate-data.mjs` → `data/climate/sdg-indicators-v1.json`；国家数量见快照 manifest） | 构建期取数域为 `api.worldbank.org`，但响应契约 `sources[].url` 屏显为 `https://datacatalog.worldbank.org/`（Data Catalog 入口） | 2026-12-01 |
| UN Stats SDG API | https://unstats.un.org/sdgapi/ | 联合国开放数据 | 是 | 否 | SDG 指标快照补充源（构建期 best effort：13.1.1/11.5.1 灾害死亡失踪与受灾人数两系列；失败优雅跳过并记录 manifest.notes） | 契约 `sources[]` 下发（随快照 manifest） | 2026-10-05 |

## 八、多智能体 LLM 服务（/api/llm/*）

> 多智能体内核（Planner/Executor/Verifier）的大模型调用代理。前端不持有长期密钥：服务端 env（`LLM_API_KEY`）或用户在"智能体 → 接入设置"自带（沿第五节 OpenAI 先例经 `x-ge-key` 换 30min HMAC 短期令牌）。provider/模型双白名单、限流与钳制见 `supabase/functions/llm/core.mjs` 头注；默认 DeepSeek。LLM 输出仅做规划/核验文本，**数据事实一律来自第七节气候工具箱契约响应**，核验器被提示词禁止编造；无 LLM 时使用本地规则规划器，数据由真实在线响应或冻结样例提供并以 `data_mode` 标注。`LLM_BASE_URL` 允许在使用服务端环境密钥时改接任意通过公网校验（拒绝环回/私有/保留地址）的 OpenAI 兼容网关，此时上游域名不再限于下表五家；用户自带密钥场景禁止自定义 base。

| 服务 | 官方 URL | 许可证 / 条款 | 免密钥 | 需注册 | 用途 | 归因文案 | 核实日期 |
|---|---|---|---|---|---|---|---|
| DeepSeek API（默认 provider） | https://api.deepseek.com/ | DeepSeek 开放平台服务条款（OpenAI 兼容） | 否（sk- 密钥，env 或用户自带，仅经 `/api/llm/exchange` 换短期令牌） | 是 | 多智能体规划器/核验器（`deepseek-chat`，function calling + 流式） | 智能体面板标注引擎与 provider | 2026-10-05 |
| 智谱 GLM 开放平台 | https://open.bigmodel.cn/ | 智谱服务条款（OpenAI 兼容 v4） | 否（同上） | 是 | 白名单备选 provider（glm-4-flash / air / plus） | 同上 | 2026-10-05 |
| Moonshot AI（Kimi） | https://api.moonshot.cn/ | 月之暗面服务条款（OpenAI 兼容） | 否（同上） | 是 | 白名单备选 provider（moonshot-v1-8k/32k、kimi-latest） | 同上 | 2026-10-05 |
| 阿里云百炼（通义千问兼容模式） | https://dashscope.aliyuncs.com/compatible-mode/ | 阿里云服务条款（OpenAI 兼容） | 否（同上） | 是 | 白名单备选 provider（qwen-turbo/plus/max） | 同上 | 2026-10-05 |
| SiliconFlow 硅基流动 | https://api.siliconflow.cn/ | 硅基流动服务条款（OpenAI 兼容聚合） | 否（同上） | 是 | 白名单备选 provider（DeepSeek-V3 / Qwen2.5-72B 等） | 同上 | 2026-10-05 |

## 九、高德地图与出行（通道登记；当前产品走浏览器直调 REST，服务端 MCP 代理为旧页归档）

> 读法：本节表格登记的是**两条通道的全部事实来源与许可边界**。当前统一入口只走浏览器直调 REST + JS API 2.0 + LOCA 2.0（见 §零）；`/api/amap/*` 服务端 MCP 代理与 `@amap-lbs/amap-gui` 只作旧页归档与 `serve.mjs` 本地兼容，静态部署不依赖。

| 服务 / 工具 | 官方 URL | 许可证 / 条款 | 密钥要求 | 当前用途与边界 | 核实日期 |
|---|---|---|---|---|---|
| 高德 MCP / Web 服务（`/api/amap/*`） | https://lbs.amap.com/api/mcp-server/summary ；Streamable HTTP `https://mcp.amap.com/mcp?key=<Web服务Key>` | 高德开放平台服务条款（托管服务，**不是**开源许可证）；具体配额/计费以控制台为准 | Web 服务 Key（`AMAP_MCP_WEB_SERVICE_KEY`，回退 `AMAP_WEBSERVICE_KEY`） | 服务端代理 15 项能力（12 核心 + 专属地图/导航/打车唤端）；工具名与入参以 `tools/list` 实测冻结在 `shared/amap-spec.mjs`；Key 只在服务端拼 URL，前端只见 `/api/amap/*` | 2026-12-01 |
| 高德数据模式（四态） | — | — | — | `realtime`（本次上游成功）/ `cached`（TTL 内或 stale 回退）/ `frozen-sample`（离线重放 `data/samples/amap/`）/ `unreachable`（Key 缺失、端点被拒、超时、网络失败且无缓存、样例缺失、限流）。不可达响应**没有** `data` 字段，不写 0 分、不写“无风险” | 2026-12-01 |
| 自建限流 | — | 本项目自建防护 | — | 单进程令牌桶（容量 6、补充 12/min）与 TTL 缓存均属**本项目自建防护**，**不是**高德官方配额；官方配额以控制台为准 | 2026-12-01 |
| 坐标系统 | — | — | — | 高德返回坐标一律 GCJ-02。当前工作台地图本身就是高德底图，直接使用、不做转换；只有已删除的旧页 God's eye view（Cesium / Three）才需要先经 `supabase/functions/shared/coord.mjs` 转为 WGS84，不得混用 | 2026-12-01 |
| 高德 JS API 2.0 | https://lbs.amap.com | 高德开放平台服务条款；技能包许可另见 `LICENSE-NOTES.md` | 当前产品由使用者在页面设置页填入 JS API Key + 安全密钥，只存本机 `localStorage`；旧页用 `AMAP_JSAPI_KEY` / `AMAP_SECURITY_JS_CODE` 服务端注入 | 工作台 3D 地图、`PlaceSearch`、LOCA 2.0 图层；旧页另含 3D 商业视图 | `amap-jsapi-skill` 编程指导；GUI 容器本地验证。**Web JS API Key 不能调用 MCP**（实测返回 `USERKEY_PLAT_NOMATCH`） | 2026-12-08 |
| `@amap-lbs/amap-gui` | https://www.npmjs.com/package/@amap-lbs/amap-gui | MIT（包元数据） | `AMAP_KEY`；新版 Key 通常需 `AMAP_SECURITY_KEY` | 本地 Electron 地图容器与 CLI 开发工具，不是浏览器运行时依赖；装在 `node_modules/`，不进 `vendor/`、预览产物与 ZIP | 2026-12-01 |
| ClawHub 高德 Skill | https://clawhub.ai/lbs-amap | ClawHub 注册表元数据报告 MIT-0；包内声明存在差异，详见 `LICENSE-NOTES.md` | 按各 Skill 原生变量 | 设置面板只做「声明/推荐」开关，前端不 import 任何 Skill；能力本身不构成地图数据或合规批准 | 2026-12-01 |
| 冻结样例 | `data/samples/amap/manifest.json` | 同高德服务条款 | 不含 Key | 15 项能力（12 核心 + 3 唤端）的采集快照（含 `captured_at` 与逐条 `fetched_at`），仅用于离线演示与契约测试；数值为采集时快照，不代表当前实况 | 2026-12-01 |

**归因要求**：任何展示高德数据/底图的界面必须保留「© 高德地图（AutoNavi）」与官方链接。3D 商业视图已在页面渲染高德底图，归因常驻容器左下角；底图审图号未核实，不填写、不推断，详情见 `MAP-COMPLIANCE-NOTES.md` 第九节。不能把本节登记表述为已获审图、已获条款批准或已确认配额。

### 3D 商业视图（高德 JS API 2.0，2026-12-01）

| 数据 / 能力 | 来源 | 许可 | 密钥 | 用途与边界 | 登记日期 |
|---|---|---|---|---|---|
| 3D 商业底图与图层（标准、卫星、路网、3D 楼块、实时路况） | 高德开放平台 JS API 2.0；服务请求经本机 `/_AMapService` → `restapi.amap.com`，样式 JSON 经 `/_AMapStyles` → `webapi.amap.com/v4/map/styles` | 高德开放平台服务条款 | Web端(JS API) Key（浏览器可见，属公开标识）；`AMAP_SECURITY_JS_CODE` 仅服务端拼接 | 仅 HTTP 主版本、用户显式开启 `earth.amap_jsapi_3d` 时加载；离线与 `file://` 预览版不加载在线底图 | 2026-12-01 |
| 点位密度热力图（含 3D） | 本项目自有城市坐标（精选八城 / 193 首都），WGS84 经 `coord.mjs` 转 GCJ-02 | 项目数据 | 同上（仅渲染，不发生服务调用） | 权重恒为 1，语义是「城市点位密度」，**不是**气候风险强度；图层名与界面文案按此标注 | 2026-12-01 |
| 商业覆盖物（POI / 边界 / 半径 / 路径） | 运行时调用：MCP 结果中带坐标的条目、JSAPI `PlaceSearch`、`DistrictSearch`、`Walking/Driving/Riding`；离线时为 `data/samples/amap/` 冻结样例 | 高德开放平台服务条款 | 同 3D 视图；CLI 相关走本地容器，不经过浏览器 | 逐条覆盖物绑定 `source / tool / as_of / data_mode`；无几何不落点、不画线；热度只表示点位密度 | 2026-12-01 |
| 长沙三选点实测块（`data-amap-demo`） | 高德 MCP `maps_geo` 逐点重测，取回时间 2026-12-03T17:25:57Z（+08:00 12-04 01:25）；2026-12-01 23:55 的 CLI `searchPOI` 初测坐标已被本次重测整体替换，不再使用 | 高德开放平台服务条款（点位数据不在本项目再分发许可范围内，仅作演示坐标） | 仅本地实测写入 JSON，运行期不重新取点 | 五一广场 (112.987363,28.194129)、洋湖国家湿地公园 (112.920564,28.133661)、梅溪湖 (112.892936,28.192540)，`measured:true`；只提供点位，不含风险、客流或韧性结论 | 2026-12-03 |

**归因与审图号**：3D 视图容器内常驻「© 高德地图（AutoNavi）」；审图号未核实，不填写、不推断（见 `MAP-COMPLIANCE-NOTES.md` 第九节）。
**密钥模型（旧页/代理通道）**：该口径只适用于 `legacy/` 归档页；当前工作台的 Key 由使用者在页面填写并只存本机 `localStorage`，见第零节。旧页 Web 端 Key 由 `serve.mjs` 在主版本页面响应中注入；安全密钥只存在于服务端环境变量，不写入源码、`vendor/`、预览产物、ZIP 与 git；浏览器侧只拿到 `serviceHost` 地址。状态位见 `/api/health` 的 `jsapi` 字段。

### 9.1 四态到 UI 的映射表（S1 新增）

四态是**跨视图的全局状态**，不是某一屏的局部标签：用户在报告第 6 段时仍必须知道这是冻结样例。映射规则只在 `app/src/composables/dataMode.ts` 与两个组件里实现一次，其他组件不得自行判断 `dataMode === 'x' ? … : …`。

**数据源**（重要）：派生自 `domain/site/evidence.ts` 的 `dominantMode()`（任务级，最弱档优先）与 `map/capabilities.ts` 五槽（能力级）。**不读 `viewMachine.dataMode`**——该字段在生产代码中从未被写入，默认值恒为 `unreachable`，渲染它等于把「不可达」当成状态显示。

| 状态 | 顶栏徽标 `DataModeBadge` | 内容区横幅 `DataModeBanner` | 可用动作 |
|---|---|---|---|
| `realtime` | 实时 · `MM-DD HH:mm` | 「数据来自高德实时检索，采集于 {time}」 | 刷新、导出 |
| `cached` | 缓存 · `MM-DD HH:mm` | 「本次使用本机缓存（{time}），点刷新可重新采集」 | 刷新、导出（文件名带口径前缀） |
| `frozen-sample` | 冻结样例 · `MM-DD HH:mm` | 「演示数据，采集于 {time}；不作为当前观测或决策依据」 | 浏览、切换实时；**导出禁用** |
| `unreachable` | 不可达（虚线空心） | 「未取得任何数据，地图不显示业务点位」+ 按原因给动作 | 去设置 / 查该填哪类 Key / 改用演示数据 / 重试 |

`unreachable` 的三选一动作按原因码分流，**不一律「去设置」**：

| 原因码 | 含义 | 动作 |
|---|---|---|
| `NO_JSAPI_KEY` / `NO_SECURITY_CODE` / `NO_SERVICE_KEY` | 未配置 | 去设置填密钥 |
| `KEY_PLATFORM_MISMATCH` | Key 平台不匹配（把 Web 服务 Key 填进了 JS API 位置，或反之） | 展开「该填哪类 Key」说明 |
| `UPSTREAM_UNREACHABLE` | 高德上游暂不可达 | 重试 / 改用演示数据 |
| `SECURITY_FAILED` | 安全密钥校验失败 | 去设置核对安全密钥与 Referer 白名单 |

`KEY_PLATFORM_MISMATCH` 必须独立于 `SECURITY_FAILED`：两者的修复动作不同（换 Key vs 重配安全密钥），合并会让用户去修错的东西。历史实现把 `USERKEY_PLAT_NOMATCH` 吞进 `SECURITY_FAILED`，S1 已修正。

**诚实性硬约束**：

- `unreachable` 不携带任何数据，地图不渲染任何业务点位；不得写 0 分、不得写「无风险」。
- `frozen-sample` 的原始采集时间（`asOf`，演示样例常量 `DEMO_AS_OF`）**常显不折叠**，移动端同样；导出按钮 `disabled` + `aria-disabled` + `tabindex="-1"`，且 `exportPdf()` 入口二次拦截。
- 颜色不是唯一区分：四态徽标同时带文字与形状（实心 / 半实心 / 斜纹 / 虚线空心）。
- 文案不出现错误码原文，不出现 `undefined` / `null` / `Error:`，每条错误必带一个可执行动作。
- `frozen-sample` 只能由用户显式选择「演示数据」或静态托管无健康接口时自动启用；自动启用时文案必须说明「未连接主版本健康接口，已使用内置样例」，不得伪装成实时。

## 十、商业评估模型口径（本项目自算，2026-12-01）

模型不引入任何外部数据源，只对上面已经取得的证据做加权与分级；单一事实源是 `supabase/functions/shared/business-model.mjs`（纯计算、无 import、时间由入参 `now` 传入），HTTP 侧动态 `import()`，`file://` 预览经 `window.__PREVIEW_CORES__.business` 注入。

| 口径 | 内容 | 边界 |
|---|---|---|
| 门店选址分（五维加权，权重和 1.00） | 客流 0.22 / 竞争 0.18 / 可达 0.22 / 韧性 0.26 / 需求 0.12，逐维由工具证据折算 0–100 后加权 | 权重与阈值全部写在模型文件内，随代码公开，不设隐藏系数 |
| 商圈韧性（木桶最低口径） | 气候 0.35 / 冗余 0.20 / 应急 0.20 / 交通 0.15 / 替代 0.10，取最低短板等级而非平均 | 目的是指出最弱一环，平均会把短板抹平 |
| 应急经营预案 | 按已评级灾种生成触发阈值、参考时窗、来源、数据模式与动作 | 规则表生成，参考性质，不构成官方防灾指令 |
| 缺证据规则 | 缺证据权重 ≥ 0.30 → `score === null`，输出「证据不足」 | 证据不足不等于低风险或高韧性，不得用 0 分兜底 |
| 不可达处理 | `unreachable` 维度不计权、不补值，单列展示 | 不可达 ≠ 0 分；不得把失败项塞进加权分母 |
| 平台评分 | 高德返回的平台自带评分/热度（如 POI 评分）只登记为 `observed`，**不进入任何评分** | 避免用第三方主观评分冒充本模型结论 |
| 坐标 | 高德坐标（GCJ-02）只作为文本证据与本项目空间锚点 | 当前工作台与 `/demo` 不转换、不投 WGS84 图层；旧页投到 Cesium/Three 前仍须经 `supabase/functions/shared/coord.mjs` 转 WGS84 |
| 限流 | 令牌桶与 TTL 缓存为**本项目自建防护** | 不是高德官方配额 |
| 气候子工具 | 原七类气候风险降为「经营韧性」子工具，SDG 权重恒为 0 | SDG 是国家层面背景，不参与商业评级 |
| 样例覆盖 | `data/samples/amap/samples/*.json` 仅覆盖北京固定参数 | POI 样例不含 `location`/`distance`，此口径下可达维度落「缺证据」并如实标注；不得改用样例参数重试凑分 |

## 当前响应与证据口径

气候响应包含 assessment_status、data_mode、sample、fetched_at、missing；样例另含 captured_at。缺证据不再默认低风险，SDG 为国家背景快照并排除城市综合风险。WFIGS 空结果不代表北京低风险；FIRMS 未配置或子源失败如实记录。GDACS 按事件去重并保留位置缺失与灾种失败。离线样例保留原始日期，不平移到今天。详细接入约定见 [AGENTS.md](AGENTS.md)；许可核实以本表登记为依据。

## 高德三类来源与长沙三选点（2026-12-04 新增 · 旧页归档）

> 本节描述旧页链路。当前工作台与 `/demo` 改为浏览器直调 REST（`app/src/services/amap.ts`），不经 `/api/amap/<工具名>` 的服务端 MCP，也没有 `amap-gui` 的 `/api/amap-gui/*` 转发；归因由 `app/src/map/compliance.ts` 统一提供。

| 来源 | 调用路径 | 本项目如何使用 | 归因与商标 |
|---|---|---|---|
| 高德地图 MCP（`maps_*`） | 前端 → `/api/amap/<工具名>` → 服务端 MCP | 空间锚点、周边检索、步行与公交路径；结论进证据链（`evidence[{tool,mode,source,as_of,captured_at,coordsys,raw}]`） | 来源写「高德地图 MCP」，不冒充官方数据产品；「高德 / AMap」为高德商标 |
| 高德 JS API 2.0 | 浏览器运行时加载 + `/_AMapService/*` / `/_AMapStyles` 代理 | 3D 商业视图的标准/卫星/路网图层与 DistrictSearch/POI/路径服务 | 3D 容器常显「© 高德地图（AutoNavi）」；品牌位不复制官方标识 |
| `amap-gui` CLI 1.0.3 | `serve.mjs` 的 `/api/amap-gui/*` 白名单子命令 | 本机容器内的实测点位与地图状态（不开放 start/stop） | 依赖本身为 MIT；本项目只转发、不再分发 |

长沙三选点（离线演示位，旧页 `legacy/index-2026-12-05.html` 内嵌 `data-amap-demo`；当前产品用 `app/src/domain/site/fixtures.ts` 的同组坐标）：

- 录制时间：`captured_at = 2026-12-03T17:25:57.226Z`，`mode = measured`，`measured: true`。
- 点位与枢纽：五一广场 `112.987363,28.194129` / 芙蓉广场(地铁站) `112.984666,28.194886`；洋湖国家湿地公园 `112.920564,28.133661` / 博才中海小学(公交站) `112.918824,28.135918`；梅溪湖 `112.892936,28.19254` / 麓云路(地铁站) `112.892164,28.190729`。
- 口径：三个点位只代表**位置与路径**，不含任何风险、客流或韧性评价；评分由 `business-model.mjs` 用同一次研判的工具证据现算，点位录制时间不等于评分时间。
- 洋湖 1500 m 内无地铁站（`地铁站` 检索 `pois: 0`），演示改以公交站作枢纽；这是实测结果，不美化、不补造。

## 十一、日地视角太阳系常量（2026-12-04 新增）

| 常量 | 来源 | 口径 |
|---|---|---|
| 半长轴 `a`（天文单位）、公转周期 `periodDays`、赤道直径 `diameterKm`、相对半径 `relRadius` | NASA Planetary Fact Sheet（公开量级，2026-12-04 人工录入 `index.html` 的 `PLANETS` 表） | 真实量级，仅用于信息卡片文案与行星相对大小；运行期不联网取数、不随版本漂移 |
| 轨道半径 `orbitR`（水星 950 … 海王星 4800，冥王星 5400） | **本项目示意表**（地球锁死 `CFG.SUN_DIST = 1600`） | 非真实比例：真实轨道跨度达 30 天文单位，无法与地球舞台同框；不得用于任何科学结论 |
| 显示半径 | `CFG.R × relRadius^0.6` | 压缩后的示意比例（气态巨行星仍明显大于岩质行星），非等比 |
| 平黄经初值 `L0` | NASA Planetary Fact Sheet 的 J2000 平黄经（度） | 仅用于演示相位，使各行星在同一天不重合；不是历表，不做位置预报 |
| 行星材质与光照 | 本项目自绘（`createPlanetMaterial()`，TSL / GLSL 双路径，不采样纹理） | 无外部贴图、无第三方素材；全场景仅太阳一个中心光源 |

矮行星（冥王星）为可选图层，设置项 `earth.dwarf` **默认 `off`**；开启后显示本体、轨道与标签并纳入全景取景。信息卡片字段（距日距离、公转周期、赤道直径）取自上表真实量级，轨道与本体大小为示意比例，界面上不表述为真实比例。
