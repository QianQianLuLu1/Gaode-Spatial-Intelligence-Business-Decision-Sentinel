# LICENSE-NOTES.md — 当前依赖许可、归因与能力边界

本文记录当前项目的代码依赖、数据归因和已移除能力，用于代码审查、发布与后续接入判断。逐源 URL、许可口径和归因文案以 [DATA_SOURCES.md](DATA_SOURCES.md) 为准；底图边界口径与人工复核边界见 [MAP-COMPLIANCE-NOTES.md](MAP-COMPLIANCE-NOTES.md)。本文不替代上游许可证或服务条款，也不把技术断言表述为法律结论。

## 一、当前代码依赖

当前统一入口 `/workbench/`（含 `?mode=demo` 演示模式）由 Vue 3 + Vite 构建，运行时依赖在 `app/package.json`；`vendor/` 五件套原为旧页运行时，旧页删除后已无消费者，不进入当前构建；项目另有一个 npm 开发依赖 `@amap-lbs/amap-gui`。锁定版本、来源与 SHA-256 基线见 `app/package-lock.json`、`vendor/vendor-lock.json` 与 `vendor/VENDORS.md`。

### 1.1 当前工作台（`app/`）运行时依赖

| 依赖 | 锁定版本 | 许可（以包内 LICENSE 为准） | 用途 |
|---|---:|---|---|
| Vue | 3.5.47 | MIT | 工作台与演示页框架 |
| Element Plus | 2.14.9 | MIT | 组件库 |
| `@element-plus/icons-vue` | 2.3.2 | MIT | 图标 |
| Pinia | 3.0.4 | MIT | 任务与能力状态 |
| vue-router | 4.6.5 | MIT | 路由（`#/report/:id`） |
| ECharts / vue-echarts | 6.1.x / 8.3.x | Apache-2.0 / MIT | 报告图表 |
| html2pdf.js | 0.14.x | MIT | 报告导出（浏览器端动态 import） |
| three | 0.185.x | MIT | 演示页三维地球（与旧页同版本） |
| zod | 4.6.7 | MIT | 入参与上游响应校验 |
| `@amap/amap-jsapi-loader` | 1.0.1 | MIT | 高德 JS API 2.0 加载 |

构建期依赖（Vite 8.4.1、vue-tsc 3.4.0、Vitest 5.1.2、jsdom、`@vue/test-utils`、TypeScript 5.9）均为 MIT/Apache-2.0，不进入分发产物。上述许可为包元数据口径，再分发前仍以各包 `LICENSE` 与 NOTICE 为准。

### 1.2 `vendor/` 运行时（旧页已删除，仅保留许可与署名留档）

> 2026-12-09 起旧页 `legacy/index-2026-12-05.html` 与 `work/legacy/` 已删除，`vendor/` 下五件套不再有消费者。
> 但**上游版权与 MIT/Apache-2.0 许可声明不得因此消失**：本表与 `DATA_SOURCES.md` 第九节继续登记来源、版本与许可，
> `serve.mjs` 代理区段的署名注释保持原样；再分发任何移植代码时仍须保留上游版权声明。

| 依赖 | 锁定版本 | 许可 | 当前用途与保留要求 |
|---|---|---|---|
| [gods-eye-view](https://github.com/bilawalsidhu/gods-eye-view) | `aa16b7c3` / v0.2.1 | MIT © Bilal Sidhu | GE 核心逻辑、代理和视觉风格的移植来源（移植代码随旧页删除）。署名现由本表、`DATA_SOURCES.md` 与 `serve.mjs` 代理区段注释承载；再分发移植代码时须保留上游版权与 MIT 许可声明。 |
| [Three.js](https://threejs.org/) | 0.185.0 | MIT | 主舞台渲染；本地 `vendor/three/0.185.0/`，importmap 锁定版本。保留来源、版本和适用许可声明。 |
| [Cesium](https://cesium.com/platform/cesiumjs/) | 1.124.0 | Apache-2.0 | GE 影像地球；本地 `vendor/cesium/1.124.0/Build/Cesium/`。保留 Apache-2.0 许可及 `ThirdParty` 中的第三方声明，不得移除 Cesium credit 容器。 |
| [satellite.js](https://github.com/shashwatak/satellite-js) | 6.0.2 | MIT | TLE 解析与 SGP4 递推；本地 `vendor/satellite.js/6.0.2/`。保留来源、版本和适用许可声明。 |
| [pbf](https://github.com/mapbox/pbf) | 3.3.0 | MIT | GTFS-RT `.pb` 浏览器端解码；本地 `vendor/pbf/3.3.0/`。保留来源、版本和适用许可声明。 |
| [i18next](https://www.i18next.com/) | 27.2.7 | MIT | 六语初始化、回退与插值；本地 `vendor/i18next/27.2.7/`。UMD 与 `vendor/i18next/27.2.7/LICENSE` 必须一同保留。 |
| [@amap-lbs/amap-gui](https://www.npmjs.com/package/@amap-lbs/amap-gui) | 1.0.3 | MIT（包元数据） | 本地 Electron 地图容器与 CLI 开发工具；装在 `node_modules/`，不进入 `vendor/` 运行时基线、预览产物或 ZIP。项目运行时**不** import 它的任何模块。 |

MIT 与 Apache-2.0 不要求额外的屏显署名，但“不要求 UI 署名”不等于可以删除版权、许可或 NOTICE。修改依赖版本、来源或镜像时，必须同步更新锁定基线并重新核对许可。

### 高德 Skill 许可登记

ClawHub `@lbs-amap` 下三个已安装 Skill 的注册表元数据均报告 `MIT-0`：`amap-lbs-skill@2.0.1`、`amap-jsapi-skill@1.1.1`、`amap-cli-skill@1.0.2`。其中 `amap-lbs-skill` 本地 `package.json` 声明 `MIT`，`amap-jsapi-skill` 的 `SKILL.md` 也声明 `MIT`。本阶段保留该差异，不擅自统一；安装目录位于被忽略的 `skills/`，不随项目分发。后续再分发前须按包内许可文件与官方页面复核。

**Skill ≠ 运行时依赖**：`/api/amap/*` 服务端 MCP 代理（旧页与 `serve.mjs` 兼容通道）由项目自有代码实现（`supabase/functions/amap/core.mjs`），协议细节来自官方 MCP 文档与 `tools/list` 实测，**不复制、不 import、不打包**任何 Skill 文件；前端只把 Skill 名称当作旧页设置面板的「声明/推荐」文案，不调用其脚本。当前工作台的 Key 与调用链见 `SECURITY.md` 第一节。

**托管服务条款**：高德 MCP 是收费/配额受控的托管服务，**没有**开源许可证。数据使用、缓存期限、展示归因与配额以高德开放平台服务条款和控制台为准，详见 `DATA_SOURCES.md` 第九节；本节只登记代码侧依赖与许可。当前产品直调的 Web 服务 REST 与 JS API 2.0 同样受服务条款约束，不自带任何开源授权。

## 二、必须保留的 UI 与数据归因

以下文案是当前接口或界面的归因契约。图层关闭时可以移除对应动态 credit；图层开启、数据展示或简报生成时不得隐去适用署名。

| 数据源 | 许可 / 使用口径 | 当前归因位置与要求 |
|---|---|---|
| Open-Meteo Forecast、Air Quality、Flood | CC BY 4.0；Flood 含 © European Commission JRC GloFAS | 展签来源行保留“天气 Open-Meteo（CC BY 4.0）”；风场层保留 `Wind: Open-Meteo (CC BY 4.0)`；气候契约的 `sources[]` 保留名称、许可与 URL。 |
| ExchangeRate-API open 端点 | 开放端点使用条款 | 展签来源行保留 ExchangeRate-API；不得把服务条款写成软件许可证。 |
| Frankfurter | 源码 BSD-3-Clause；数据 © European Central Bank | 展签来源行保留 Frankfurter / 欧洲央行参考汇率口径。 |
| Launch Library 2 / The Space Devs | 数据 CC BY-SA 4.0 | `ge-credit-extra` 保留 `Launches: Launch Library 2 / The Space Devs (CC BY-SA 4.0)`。 |
| OSRM on FOSSGIS / OpenStreetMap | 底层数据 ODbL 1.0；实例限速 | 路线信息条保留 `路线数据 © OpenStreetMap 贡献者（ODbL 1.0）/ FOSSGIS`。 |
| OpenStreetMap 派生数据中心 | ODbL 1.0 | credit 与详情保留 `Data centers © OpenStreetMap contributors (ODbL 1.0)` 及其中文对应文案。 |
| OpenInfra Map / OSM 派生大坝 | ODbL 1.0 | credit 与详情保留 `Dams © OpenInfra Map / © OpenStreetMap contributors (ODbL 1.0)` 及其中文对应文案。 |
| MBTA、CapMetro、Metro Transit、HSL、OVapi、Entur、TransLink | 各发布方开放数据条款；现有汇总口径为 CC0 / CC BY 4.0 / Apache-2.0 | `ge-credit-extra` 保留完整的 GTFS-RT 发布方与许可汇总，不得只写“公共交通”。 |
| Blue Bikes、BIKETOWN | GBFS 开放数据 | `ge-credit-extra` 保留 `GBFS: Blue Bikes (Lyft) · BIKETOWN (Lyft)`。 |
| Esri World Imagery | Esri Master Agreement | Cesium credit 容器保留 `Esri, Maxar, Earthstar Geographics`，不得遮盖或移除。 |
| NASA GIBS | NASA 开放数据 | imagery provider credit 保留 `NASA EOSDIS GIBS`。 |
| DataV GeoAtlas areas_v3 | 官方行政区划数据衍生集；具体使用条件以发布页为准 | 当前演示底图 `data/demo-source/geo.json` 由该口径导出，来源注记随 `data/demo-source/README.md` 与 `MAP-COMPLIANCE-NOTES.md` 保留（旧的 `work/legacy/fix-china-boundary.mjs` 已随旧页删除）；不得把 DataV 描述为审图批准。 |
| Natural Earth 110m Admin-0 | 公有领域 | 保留 GeoJSON 装载注记中的 Natural Earth 来源声明；公有领域不免除人工地图合规复核。 |
| 气候风险数据源 | 逐源条件见 `DATA_SOURCES.md` 第七节 | `supabase/functions/climate/core.mjs` 的 `sources[]` 是强制契约；前端简报必须展示实际使用源的名称、许可和 URL。中央气象台、WAQI、GDACS 等有专门归因要求的来源不得省略。 |
| 高德地图 / 出行 | 高德开放平台服务条款（托管服务，非开源许可） | 当前工作台地图常驻归因「© 高德地图(AutoNavi)」（`app/src/map/compliance.ts`），报告与导出件同源；`MAP_APPROVAL_CODE=null` 只显示「审图号待核实」。`/api/amap/*` 兼容通道一旦展示高德数据，同样必须保留归因并如实标注 `data_mode`（`realtime`/`cached`/`frozen-sample`/`unreachable`），不得把离线样例写成实况。 |

CelesTrak、USGS、NOAA NHC / nowCOAST、NIFC WFIGS、NASA FIRMS 等公开数据源按各自条款使用；即使没有强制屏显署名，也不得删除现有来源元数据或把接入成功表述为条款已获批准。

## 三、已移除能力与技术理由

下列能力自 **2026-10-04** 的移除实施日起不在当前项目中，相关图层、代理和依赖资产不得仅因旧文档或旧分享链接存在而自动恢复。

| 已移除能力 | 原上游 / 代理 | 许可、隐私或技术边界 | 移除理由 |
|---|---|---|---|
| 民航航班实时追踪 | adsb.lol；`/api/aircraft` | 第三方聚合的再分发与时效约束；实时位置可关联个人 | 与气候风险主线弱相关，且引入不必要的位置数据暴露。 |
| 全球军机追踪 | adsb.lol `/v2/mil`；`/api/mil` | 军事目标实时位置具有安防敏感性 | 不属于公共气候服务所需数据，保留会扩大敏感信息暴露面。 |
| 全球航班快照 | OpenSky；`/api/opensky` | CC BY-SA 4.0 署名与相同方式共享要求；航空器位置敏感性 | 无直接气候价值，且需承担额外许可与位置数据处理义务。 |
| AIS 船舶追踪 | AISStream；`/api/vessels` | 需密钥，商业使用条件另核；MMSI 可关联船主或运营者 | 与主线弱相关，实时轨迹和账号条款均非必要依赖。 |
| 电台广播 | radio-browser；`/api/radio` | 社区聚合内容，版权与内容审核不可控 | 无法稳定保证广播内容、版权和展示范围，且与气候数据无关。 |
| 军事设施 | Overpass / OSM；`/api/overpass?kind=mil` | 数据虽为 ODbL，设施点位仍具有安防敏感性 | 开放数据许可不代表适合聚合展示敏感设施。 |
| ALPR 摄像头点位 | Overpass / OSM；`/api/overpass?kind=alpr` | 车牌识别监控点位与个人数据保护高度相关 | 避免将监控基础设施作为公共图层聚合展示。 |
| 实时交通流瓦片 | TomTom；`/api/traffic/{z}/{x}/{y}.png` | 商业 API 需密钥与结算，展示用途受条款约束 | 减少商业账号依赖和密钥管理面；当前气候场景不需要实时车流。 |
| 海底电缆 | TeleGeography，浏览器直连 pinned 数据 | CC BY-NC-SA 3.0，非商用限制 | 当前分发与使用场景不能自动满足非商用条件，保留会引入不可控许可风险。 |
| 实景 3D Tiles | Google Photorealistic 3D Tiles | 商业 API 需密钥、结算和在线服务 | 不属于必需渲染路径，避免商业云账号与外部服务强耦合。 |
| 交通摄像头静帧 | DriveBC / Fintraffic；`/api/cctv`、`/api/cctv/frame` | 画面可能包含人脸、车牌等个人数据，内容不可控 | 无法保证公开画面中的个人数据边界，且与气候风险无关。 |

连带移除项包括：只服务于航班、军机、OpenSky、船只四类的 glTF 3D 机型系统、`models/` 资产及 Sketchfab 署名；绑定收音机和摄像头的 `control_radio`、`control_cctv` 语音工具；TomTom、AISStream、Google Maps 的密钥校验规则；`.glb` MIME 配置和对应启动日志。删除资产后，相关署名随资产终止；当前代码不得继续引用这些已删除能力。

恢复任何已移除能力前，必须重新完成数据源登记、许可适用性判断、隐私与安防影响评估、密钥/结算安排、归因设计和接口审查。未完成上述步骤时保持移除状态。

本节只覆盖**数据源类**移除能力。旧页（`/legacy`）携带的**归档能力**——`earth.*` 设置键、`GLCustomLayer` 共享上下文、WebGPU/TSL/GLSL 降级链、Three.js/Cesium 多引擎与三视图互斥、21 个语音工具、多底图与图层开关——同样不得回归，完整清单与机器断言见 `AGENTS.md`「归档能力禁用清单」。

## 四、当前兼容性与旧密钥残留

- 旧页已于 2026-12-09 删除，GE 图层注册表与 `earth.ge_layers_v2` 持久化键随之消失；**当前代码不读写任何 `earth.*` 键**（`work/check-build.mjs` 与 `work/check-controls.mjs` 各有一条零命中断言）。当前产品只有 `sentinel.locale` 与 `sentinel.amap-keys.v1` 两个本机键。
- 旧版本可能在本机浏览器残留 `earth.*` 物理键（如 `earth.ge_key_tomtom`、`earth.ge_key_ais`、`earth.ge_key_gmaps`、`earth.ge_layers_v2`）。当前代码不读取、不校验、不发送这些旧值，也不主动删除；用户可通过浏览器站点数据管理自行清除。
- 文档、日志和截图不得记录任何真实密钥值。旧键名只用于说明兼容性，不表示对应能力仍然存在。

## 五、可复现检查

以下命令均在项目根目录执行；结果以命令实际输出为准。

```bash
node work/fetch-vendor.mjs --check   # 零网络核对本地依赖来源与 SHA-256 基线
npm run check:backend               # 天气、汇率等共享核心与本地代理检查
npm run validate                    # 产物结构、演示数据同源、文档索引、设置面板控件、视图机反向守卫
node work/fix-china-boundary.mjs --check  # 底图数据合规断言，不等于人工地图复核
```

依赖检查只验证文件与锁定基线，不重新授予许可；底图断言只验证有限几何条件，不替代官方标准地图对照或审图号核实。

## 高德 JS API 2.0（2026-12-01 新增）

- **许可与条款**：三维商业视图使用高德开放平台 JavaScript API 2.0，按《高德开放平台服务条款》与 JS API 使用规范调用（说明入口 https://lbs.amap.com/api/javascript-api-v2/summary ）。本项目不对该 SDK 做二次分发。
- **未 vendor**：`vendor/` 目录与 384 个文件的 SHA-256 基线**未改动**（`npm run check:vendor` 通过）。JSAPI 加载器与地图运行时由浏览器在运行时向高德官方域名加载，属在线使用而非本地再分发，因此不进入 `vendor/` 清单，也不参与离线校验。
- **代理边界**：`/_AMapService/*` 与 `/_AMapStyles` 只转发请求并追加 `jscode`，不缓存、不落盘、不改写上游响应内容，不构成对高德数据的分发或再许可。
- **资产变更（历史记录，旧页已于 2026-12-09 删除）**：`legacy/index-2026-12-05.html` 新增视图容器与图层/视角逻辑（当时位于仓库根 `index.html`，2026-12-06 迁入 `legacy/`）；`serve.mjs` 新增两段代理与旧页运行期配置注入；`src/locales/*.json` 每种语言新增 39 个键并重建 `resources.generated.js`；`offline-preview/` 重建（产物已排除 JSAPI 与代理配置）。**无新增 npm 依赖、无新增第三方包**。
- **不含许可承诺**：本节只记录来源与调用方式，不构成对高德地图数据商用授权的确认。

## 报告分区骨架屏造型（2026-12-02 新增）

- **仅借鉴造型、未引入代码（历史记录）**：旧页的 `.ma-skel-*`（行盒、宽度阶梯、呼吸闪烁）参照 [skeleton-screen-css](https://github.com/nullilac/skeleton-screen-css) v1.1.0（MIT © nullilac）的版式思路，按本项目设计令牌（`--t-skim`、`--t-breath`、`--line`、`--r-xs`）与既有 `wShimmer` / `skelBreath` 关键帧重写；**没有** 复制其源码、未放入 `vendor/`、未新增任何 npm 或运行时依赖，因此不承担再分发义务。若日后改为直接引用其源码或 CSS 文件，须在此登记版本、许可并保留版权声明。
- **仅评估未引入**：[SpinKit](https://github.com/tobiasahlin/SpinKit)（MIT © Tobias Ahlin）与 [react-loading-skeleton](https://github.com/dvtng/react-loading-skeleton)（MIT © David Tang）在方案调研阶段比较过加载指示与骨架形态，最终未引入——前者面向独立加载指示器而非报告分区骨架，后者要求 React 运行时，与本项目零运行时依赖约束冲突。


## 地图 MCP / CLI / Skill 的归因与许可边界（2026-12-04 新增；2026-12-08 标注：以下均为旧页与兼容通道口径，当前产品走浏览器直调 REST + JS API 2.0 + LOCA 2.0）

- **高德地图 MCP（Streamable HTTP）**：`maps_*` 工具经 `serve.mjs` 的 `/api/amap/<工具名>` 转发，服务端持 `AMAP_MCP_WEB_SERVICE_KEY`。本项目不缓存为可分发数据包、不转售、不再许可；`data/samples/amap/samples/*.json` 只是本机调用结果的**回放样例**，用于断网演示与回归，随仓库分发时须保留来源、采集时间与「样例」标记。
- **高德 JS API 2.0（地图开发 Skill 指向的运行时）**：浏览器在运行时向高德官方域名加载，`/_AMapService/*`、`/_AMapStyles` 只转发不落盘；`amap-jsapi-skill` 只作能力声明与参数来源，不被 `import` 进页面，因而不构成对本 Skill 源码的再分发。
- **`@amap-lbs/amap-gui` CLI 1.0.3（MIT）**：作为依赖安装、经 `serve.mjs` 白名单子命令转发，未修改源码、未 vendor 其二进制；容器生命周期由使用者自行启动，本项目不代为分发镜像。
- **`@lbs-amap/amap-lbs-skill` / `amap-cli-skill`**：页面只登记名称、版本与路径，不复制其代码，也不把其文档内容并入本项目文档；如后续直接引用其源码，须在此登记版本与许可并保留版权声明。
- **品牌与商标**：改名后的产品名与页面品牌位只为署名，不构成对「高德 / AMap / AutoNavi」商标的任何授权主张；详见 [MAP-COMPLIANCE-NOTES.md](MAP-COMPLIANCE-NOTES.md) 第十二节。

## 分区加载与呈现动画（2026-12-04 新增）

本轮把「商业决策台」拆成 7 个分区，并给报告区各块与决策台补齐加载生命周期（最低显示时长、自上而下呈现）。动效造型参考了三个 MIT 项目，**都只沿用造型与关键帧语义，没有复制源码、没有放入 `vendor/`、没有新增 npm 或运行时依赖**，因此不承担再分发义务；若日后改为直接引用其源码或样式文件，须在此补记版本、许可并保留版权声明。

- **[skeleton-screen-css](https://github.com/nullilac/skeleton-screen-css) 1.1.0（MIT © nullilac）**——沿用其「行盒 + 宽度阶梯 + 微光」骨架版式。本轮新增 `.bizCard-skel`（三卡骨架）、`.bizCard-skel .is-value`（首行按数值行高 1.9em）与 `maSkelLine` 复用，宽度与行高仍按本项目 `--line`、`--r-xs`、`--t-skim`、`--t-breath` 重写，未拷贝其 CSS。
- **[SpinKit](https://github.com/tobiasahlin/SpinKit) 2.0.1（MIT © Tobias Ahlin）**——参考其加载指示的形态，落地为单元素转弧 `.sk-chase`（1em 圆 + `.14em` 缺口边框 + `skChaseSpin` 0.9s 线性旋转，`will-change:transform` 只占一个合成层），用作「状态提示区」、对比行内联加载环，以及报告区每个数据模块块状态行里的加载环与步骤行环（2026-12-04 第二轮：报告区由 15 块拆为 21 块，八个取数模块各自成块，环成为模块级统一加载视觉）；未引入其 CSS 文件，也未再渲染其六点结构（小尺寸下点状环读不出"在转"）。
- **[AOS (Animate On Scroll)](https://github.com/michalsnik/aos) 2.3.4（MIT © Michał Sajnóg）**——只借用其 `fade-down`（10px 位移 + 透明度，原为 8px，2026-12-04 第二轮加大到 10px 让"自上而下"更可感）过渡语义来描述「自上而下逐块落位」，实际由原生 Web Animations API（`element.animate`）按 `--t-in`/`--ease`/`--t-step` 令牌驱动，**没有**引入其 JS 运行时与滚动监听。

评估后**未采用**的同类方案及理由：

- [animate.css](https://github.com/animate-css/animate.css) 4.1.1：许可是 **Hippocratic-2.1**（非 OSI 认可），与本项目「MIT/Apache 依赖基线」不兼容。
- [@formkit/auto-animate](https://github.com/formkit/auto-animate) 2.x（MIT）：需要引入 JS 运行时做 DOM 增删动画，违反「单文件、零运行时依赖」硬约束。
- [NProgress](https://github.com/rstacruz/nprogress) 0.2.0（MIT）：顶部进度条语义与「分区独立加载」不匹配，且会造成「整页在等一个数」的错觉。

本轮资产变更（旧页，历史记录）：`legacy/index-2026-12-05.html` 新增两个设计令牌 `--t-hold`/`--t-step`、骨架/加载环/呈现相关 CSS 与决策台分区 JS；`src/locales/*.json` 每种语言新增 6 个键并重建 `resources.generated.js`；`offline-preview/` 重建。**无新增 npm 依赖、无新增第三方包、无 vendor 变更**。

2026-12-04 第二轮（模块拆分 + 统一加载视觉）资产变更（旧页，历史记录）：`legacy/index-2026-12-05.html` 报告区由 15 块拆为 21 块（新增 7 个逐灾种模块块，SDG 改为逐工具就绪）、`--t-hold` 由 `.6s` 调到 `.8s`、新增模块标题/加载环/步骤环样式与 `maSecRing`/`maSecStatus`/`maSecHazard*` JS；`work/sec-scenarios.mjs`、`work/motion-scenarios.mjs`、`work/gui-check.mjs` 断言随板块数派生；`AGENTS.md`、本文件同步；`offline-preview/` 重建。**仍未新增 npm 依赖、未新增第三方包、未改 `vendor/`、未新增语言键**。