# 参赛能力清单（高德空间智能商业决策哨兵 · 第 8 阶段收口）

定稿日期：2026-12-01，第 7 阶段复核 2026-12-02，第 8 阶段改口径 2026-12-04（产品名与默认落地从「城市气候风险哨兵」改为「高德空间智能商业决策哨兵」，功能与架构未重写）。
范围：高德空间智能商业决策哨兵（仓库目录 `纤璐-城市气候风险哨兵`）中与高德相关的全部能力，以及演示与核验口径。

## 1. 已安装能力（本机实测）

| 能力 | 版本 | 安装位置 | Web 端是否可用 |
|---|---:|---|---|
| `@lbs-amap/amap-lbs-skill` 位置服务 | 2.0.1 | `skills/@lbs-amap/amap-lbs-skill` | 可声明；调用走服务端 Web 服务 Key |
| `@lbs-amap/amap-jsapi-skill` 地图开发 | 1.1.1 | `skills/@lbs-amap/amap-jsapi-skill` | 可用（3D 视图、覆盖物、服务插件） |
| `@lbs-amap/amap-cli-skill` CLI 技能 | 1.0.2 | `skills/@lbs-amap/amap-cli-skill` | 不在 Web 内执行，仅作指令来源 |
| `@amap-lbs/amap-gui` CLI / GUI 容器 | 1.0.3 | `node_modules/@amap-lbs/amap-gui` | 可用（经 `serve.mjs` 转发白名单子命令） |
| 高德 MCP（Streamable HTTP） | — | 服务端 `AMAP_MCP_WEB_SERVICE_KEY` | 可用（研判步骤里的 POI / 地理编码结论） |

复核结论（2026-12-02）：
- 市场「4 个主项」中真正安装的是 3 个 Skill（位置服务 / 地图开发 / CLI 指令）+ 1 个 CLI-GUI 容器 `@amap-lbs/amap-gui@1.0.3`（`node_modules` 实测版本与 CLI 入口 `dist/cli/index.js` 均存在）。`amap-skill-android` / `amap-skill-ios` 在页面登记为 `installed:false`，**未安装、不调用**，设置面板对应开关恒灰。
- 版本号存在两处元数据不一致，**按 SKILL.md 与页面登记为准**，差异待市场侧核验：`amap-jsapi-skill` 的 `_meta.json` 写 1.0.8、`SKILL.md` 写 1.1.1；`amap-lbs-skill` 的 `package.json` 写 1.0.0、`_meta.json` 与 `SKILL.md` 写 2.0.1。
- 页面声明只读 `AMAP_SKILL_REGISTRY`（`index.html:6347`），不 `import` 任何 Skill 代码；`amap-cli-skill` 只进 `skill_packages`，不进 `skills` 声明数组（`index.html:15347`）。

声明口径：页面只把「已安装 + 版本 + 路径 + 提供能力」写进 `window.__EARTH_AMAP_DECLARATION__`，**不 import 任何 Skill 代码**；开关只表示「向执行智能体声明或推荐」。

### 1.1 能力 → 实际调用位置 → 用途（复核逐项 grep 命中，未命中一律降级）

行号为 2026-12-02 复核快照；函数名与路由名是稳定锚点，行号漂移以函数名为准。15 项 MCP 的**唯一白名单**是 `supabase/functions/shared/amap-spec.mjs`（`AMAP_REQUIRED` 12 项 + `AMAP_OPTIONAL` 3 项），HTTP 入口统一是 `serve.mjs` 的 `/api/amap/<工具名>`（`serve.mjs:1479`），内核在 `supabase/functions/amap/core.mjs`（TTL 缓存 + 四态 `data_mode`）。

| 能力 | 实际调用位置（文件 / 函数或路由） | 用途 |
|---|---|---|
| `maps_geo` 地理编码 | `amap-spec.mjs:57` 白名单 → `/api/amap/maps_geo` → `index.html:12455` `MA_TOOLS.amap_geo`、`MA_DEFAULT_STEPS`（`index.html:12679`）、`amap3dBundleFromResults`（`index.html:6841` 取 `amap_geo` 作锚点） | 中文地名 → GCJ-02 空间锚点；选址与全部覆盖物的唯一坐标入口 |
| `maps_regeocode` 逆地理 | `amap-spec.mjs:58` → `/api/amap/maps_regeocode` | 坐标反查地址与行政区，用于门店/地块地址核对 |
| `maps_ip_location` IP 定位 | `amap-spec.mjs:59` → `/api/amap/maps_ip_location` | 无坐标时的城市级粗定位，**不参与选址评分** |
| `maps_weather` 天气 | `amap-spec.mjs:60` → `/api/amap/maps_weather` | 研判输入（天气实况），与气候工具分开计权 |
| `maps_direction_bicycling` 骑行 | `amap-spec.mjs:61` → `/api/amap/maps_direction_bicycling` | 短途可达性事实（access 维） |
| `maps_direction_walking` 步行 | `amap-spec.mjs:62` → `/api/amap/maps_direction_walking`，派生步 `maDeriveRouteSteps`（`index.html:12858`） | 最后一公里与到店动线 |
| `maps_direction_driving` 驾车 | `amap-spec.mjs:63` → `/api/amap/maps_direction_driving` | 补货/仓储→门店时窗估算 |
| `maps_direction_transit_integrated` 公交 | `amap-spec.mjs:64` → `/api/amap/maps_direction_transit_integrated` | 公共交通可达性（枢纽步） |
| `maps_distance` 距离 | `amap-spec.mjs:65` → `/api/amap/maps_distance` | 直线距离与半径核对，校验周边搜索半径是否越界 |
| `maps_text_search` 关键词 POI | `amap-spec.mjs:66` → `/api/amap/maps_text_search`；JSAPI 侧 `PlaceSearch` 见 `amap3dEnrichBundle`（`index.html:6236`） | 业态/竞品枚举（如「商场」），城市内检索 |
| `maps_around_search` 周边 POI | `amap-spec.mjs:67` → `/api/amap/maps_around_search`，派生步 `maDeriveSpatialSteps`（`index.html:12839`：业态 / 枢纽 / 应急三类） | 商圈业态密度、枢纽距离、应急设施覆盖 |
| `maps_search_detail` POI 详情 | `amap-spec.mjs:68` → `/api/amap/maps_search_detail` | 补齐 POI 名称/类型/地址，供证据卡展示 |
| `maps_schema_navi` 导航唤端 | `amap-spec.mjs:69` → `/api/amap/maps_schema_navi` | 唤端到手机导航；只产生动作，不产生证据 |
| `maps_schema_take_taxi` 打车唤端 | `amap-spec.mjs:70` → `/api/amap/maps_schema_take_taxi` | 唤端打车，用于应急调度的最后一环 |
| `maps_schema_personal_map` 专属地图唤端 | `amap-spec.mjs:74` → `/api/amap/maps_schema_personal_map` | 把选点打包成专属地图分享给商户/运营方 |
| `amap-lbs-skill` 2.0.1 位置服务 | 声明：`amapDeclaration`（`index.html:15343`）→ `window.__EARTH_AMAP_DECLARATION__`（`index.html:15409`） | 向执行智能体声明位置服务能力；页面不 import 其代码 |
| `amap-jsapi-skill` 1.1.1 地图开发 | 同上声明入口；实现依据见 `work/AMAP-CAPABILITY-ADDENDUM.md` §1 官方参考文档清单 | 3D 视图、图层、覆盖物的官方写法来源 |
| `amap-cli-skill` 1.0.2 CLI 技能 | 同上声明入口；指令文本由 `amap3dGuiCommands`（`index.html:6387`）生成 | 提供白名单子命令样板；不在 Web 内执行 |
| `@amap-lbs/amap-gui` 1.0.3 CLI/GUI 容器 | `handleAmapGuiRoute`（`serve.mjs:474`）+ 参数白名单 `amapGuiArgs`（`serve.mjs:368`）+ 子命令表 `AMAP_GUI_CMDS`（`serve.mjs:334`）；前端双屏面板 `amap3dGuiCommands` | 本地容器验证、CLI 与页面双屏对照 |
| CLI `status` | `GET /api/amap-gui/status`（`serve.mjs:491`） | 容器是否 running / port / mapReady / center / zoom |
| CLI `mapState --action get` | `/api/amap-gui/run`，`action` 只放行 `get`（`serve.mjs:385`） | 读回容器当前视野，做双屏一致性核对 |
| CLI `searchPOI` | `/api/amap-gui/run`，`keyword/city/radius/pageSize/pageIndex` 校验（`serve.mjs:392`） | 长沙三选点实测取数与商圈 POI 补充 |
| CLI `route`（仅 driving） | `/api/amap-gui/run`；`walking` / `riding` 均未实测，统一返回 400 `type_unverified` | 驾车路线与距离核对 |
| JSAPI 加载器注入 | `amap3dLoadLoader`（`index.html:5714`） | 按开关按需加载 `loader.js`，默认不加载 |
| `AMapLoader.load` + `new AMap.Map({viewMode:'3D'})` | `amap3dEnable`（`index.html:6987`）、容器尺寸兜底 `amap3dWaitSize`（`index.html:6974`） | 3D 商业视图建图，默认关 |
| 标准/卫星/路网/3D 楼块/实时路况图层 | `amap3dBuildLayer`（`index.html:5725`）、`amap3dRenderLayers`（`index.html:5822`） | 底图与商业图层切换，逐层可关 |
| `AMap.HeatMap` 点位密度热力 | `amap3dHeatLayer`（`index.html:5741`） | 客流与韧性分布（点位密度，权重恒 1，≥8 点才构造） |
| `AMap.Marker` 点覆盖物 | `amap3dMarkers`（`index.html:5787`）、`amap3dBuildOv`（`index.html:5914`） | POI/竞品/门店落点，8 类覆盖物统一构造器 |
| `AMap.LabelMarker` + `LabelsLayer` 避让 | `amap3dShouldLabel`（`index.html:5909`）、`amap3dBuildOv`（`index.html:5939/5942`） | 点数 >200 时改用避让标注（当前实测最多 193 个首都点，尚未触发） |
| `AMap.Polygon` / `Circle` / `Polyline` 矢量图形 | `amap3dBuildOv`（`index.html:5976/5993/6010`） | 行政区/商圈边界、可达半径、路径与距离 |
| `AMap.DistrictSearch` 行政区边界 | `amap3dEnrichBundle`（`index.html:6242`） | 取「长沙市」边界环（实测 4910 点）；境外返回无数据即标 `out_of_service` |
| `AMap.PlaceSearch` 关键词 POI | `amap3dEnrichBundle`（`index.html:6263`） | 按演示关键词补真实 POI（实测「商场」补 6 条），无几何只进缺口 |
| `AMap.Walking` 步行路径 | `amap3dEnrichBundle`（`index.html:6284`） | 锚点→最近 POI 的到店动线；拿不到 path 不画线 |
| `AMap.Driving` 应急就医路线 | `amap3dEnrichBundle`（应急设施 PlaceSearch 补终点几何 + `new AMap.Driving`）、`amap3dBuildOv`（红色 `#ff6b6b` 线）、`amap3dInfoHtml`（距离/耗时/目的地） | 锚点→最近医院；2026-12-05 真实 Key 实测：五一广场 → 长沙和谐医院 1,819 m / 12 min，`realtime`；证据见 `work/driving-evidence-2026-12-05/` |
| `AMap.InfoWindow` 证据卡 | `amap3dOpenInfo`（`index.html:5899`）、`amap3dInfoHtml`（`index.html:5882`）、`index.html:5921` 构造 | 逐项展示来源 / 时间 / 数据模式 / 距离 / 缺口原因 |
| 覆盖物图例与逐类开关 | `amap3dRenderLegend`（`index.html:6077`）、`amap3dOvToggle`（`index.html:6068`） | 8 类图例常驻，关层后仍留图例并标原因 |
| `AMap.GLCustomLayer` | `amap3dToggleGlcustom`（`index.html:6554`） | 实验增强：共享 WebGL 上下文叠加 Three.js；默认关，失败只提示 |
| 视角与分享 | `amap3dSharePayload`（`index.html:6610`）、`amap3dShareApply`（`index.html:6688`） | `#ge_share=` 复原板块 / 图层 / 覆盖物 / 相机 |
| 三视图互斥 | `setAmap3D`（`index.html:7066`）、`index.html:11760`（进上帝视角先退 3D） | Three.js 主地球 / 3D 商业视图 / 上帝视角互不干扰 |
| serviceHost 安全密钥代理 | `handleAmapServiceRoute`（`serve.mjs:260`）→ `https://restapi.amap.com/*` | 前端请求带出的 `jscode` 只在服务端拼接，密钥不出浏览器 |
| 样式 JSON 代理 | `handleAmapStyleRoute`（`serve.mjs:276`） | 路由常驻；前端默认走 `amap://styles/dark`，不主动请求 |
| 运行期配置注入 | `amapJsapiConfigScript`（`serve.mjs:290`） | `window._AMapSecurityConfig.serviceHost` + `window.__GE_AMAP_JSAPI__`，只在主版本页面注入 |
| 状态位 | `amapJsapiHealth`（`serve.mjs:312`）→ `/api/health.jsapi` | configured / security_code_configured / enabled / mode / service_host / `security_code:'server-only'` |
| GCJ-02 统一坐标入口 | `supabase/functions/shared/coord.mjs` `wgs84ToGcj02` / `gcj02ToWgs84`，调用点 `amap3dCities`（`index.html:5770`）、`amap3dMarkers`、分享载荷 | 所有城市/POI 坐标进图层前统一转换，避免 WGS 直画偏移 |
| Web 服务 API（被 MCP 依赖） | 地理编码 / 逆地理 / 天气 / 路径 / 距离 / POI / IP 定位全部经 `/api/amap/*`；`serviceHost` 侧白名单 `/v3|v4/<段>` | 逐条对应上表 MCP 行，不另开直连通道 |

### 1.2 仅声明或未实际调用（不得冒充已调用）

| 能力 | 状态 |
|---|---|
| `terrain: true` 3D 地形 | 未启用（需 v2.1Beta），仅文档标注为可选 |
| `AMap.convertFrom()` | **未调用**；自有坐标统一走 `coord.mjs`，保留为外部坐标源入口 |
| `AMap.Geocoder` 地理编码插件 | 未调用；地理编码/逆地理一律走 MCP `maps_geo` / `maps_regeocode` |
| `AMap.Transfer` / `AMap.Riding` 插件 | 未调用；公交事实走 MCP `maps_direction_transit_integrated`，骑行走 MCP `maps_direction_bicycling` |
| Loca 数据可视化 / AMapUI / 独立 3D 热力产品 | 未调用 |
| CLI `getLastEvent` | 在白名单但界面不生成该指令，未实测 |
| CLI `mapState --action set` | 不开放（只放行 `get`），未实测 |
| CLI `route --type walking` | 返回 400 `type_unverified`，未实测 |
| CLI `start` / `stop` | 不开放给 Web，容器由使用者在终端启动 |

> `AMap.Driving` 已移出本节：2026-12-05 真实 Key 在线实测通过（五一广场 → 长沙和谐医院，1,819 m / 12 min），调用位置见 §1.1；离线/未配置时按四态显示，不加载即不画线。

> 第 7 阶段复核修正：`AMAP-CAPABILITY-ADDENDUM.md` §3 曾把 `InfoWindow` / `PlaceSearch` / `Polygon|Circle|Polyline` / `LabelMarker` / `Walking` / `DistrictSearch` 标为「未调用」，那是第 5 阶段的状态；第 6 阶段 3D 覆盖物已实际接入（行号见 §1.1）。以代码为准，addendum 已同步修订。


## 2. 页面能画的覆盖物（8 类）

POI 点位、竞品点位、行政区边界、商圈边界、可达半径、路径与距离、门店 / 地块详情、客流与韧性分布（点位密度）。逐类构造器、几何要求与证据字段见 `work/AMAP-OVERLAY-MAPPING.md`。

硬规则：没有几何就不画；热力只做点位密度（权重 1/点，≥8 点才构造）；每类可单独关，关了仍留图例并标原因。

## 3. CLI 子命令开放范围

| 子命令 | Web 端 | 本阶段实测 |
|---|---|---|
| `status` | 允许 | 是（running / port / mapReady / center / zoom） |
| `mapState --action get` | 允许（只放行 `get`） | 是（容器未运行时返回 502，不伪造） |
| `searchPOI --keyword --city --radius --pageSize --json` | 允许 | 是（长沙三选点） |
| `route --from --to --type` | 仅允许 `driving`；`riding` 与 `walking` 未实测，一律 400 `type_unverified` | `driving` 已实测 |
| `getLastEvent` | 列入白名单 | 未实测，界面不生成该指令 |
| `mapState --action set` | **不开放** | 未实测 |
| `start` / `stop` | **不开放** | 未实测，容器由使用者在终端启动 |

转发边界：同源 + 32 位 hex 令牌 + 参数白名单与范围校验 + 单并发、最小间隔 1.5s、60s 内 6 次限流 + 20s 超时 + 8KB 输出截断 + 日志脱敏。详见 `SECURITY.md` 第 8 节。

## 4. 数据模式与标注

`realtime`（本次在线取回）、`cached`（服务端缓存）、`frozen-sample`（冻结样例重放）、`unreachable`（不可达）。每条覆盖物都带 `source / tool / as_of / data_mode`，证据弹窗逐项显示；未取到就写「未取得结果」，不补造数值、不写成低风险或低热度。

## 5. 六语与可及性

六语：ar / zh / en / fr / ru / es，1926 键、占位符一致（`npm run validate` 通过）。新增 69 键覆盖覆盖物图例、板块定位提示、CLI 双屏面板、能力声明面板。ar 走 RTL，`dir` 随语言切换。图例与两个面板是运行时拼装，切语言时在 `refreshLanguageUI` 中重绘，不依赖 `data-i18n`。

可及性：覆盖物图例每行按钮带 `aria-pressed` 与「切换覆盖物：{{name}}」标签；两个面板 `role="region"` + `aria-live="polite"`；CLI 结果区有独立标题；3D 舞台有 `aria-label` 与区域说明。

## 6. 附录 B · 录屏分镜（30 秒 / 90 秒）

30 秒（单镜头不切场景）：

| 时间 | 画面 | 解说要点 |
|---|---|---|
| 0–5s | 主地球切到「世界首都 193」，进入 3D 视图 | 三板块各有默认落点，切换即跟随 |
| 5–12s | 3D 视图定位伦敦，右下角图例出现 8 类 | 图例常驻，不藏在「图层」抽屉里 |
| 12–20s | 切「中国全境 34」→ 长沙，3 个实测选点 + 关键词 POI 落点、行政区边界、热度 | 点位来自真实 CLI/JSAPI 取回；热度只表示点位密度 |
| 20–26s | 点开一个 POI 的证据卡 | 来源 / 时间 / 数据模式 / 距离逐项可见 |
| 26–30s | 打开设置页两个面板，展示指令与「未取得结果」文案 | 只声明能力、只发白名单子命令，不启动桌面进程 |

90 秒加两段：

- 关闭 POI 图层 → 图例标 `layer_off`、计数归零 → 重开恢复（约 10s）。
- 复制视野链接 → 另开标签还原板块 / 图层 / 覆盖物 / 相机（约 15s）。
- 切到 English，面板与图例即时变英文（约 8s）。

## 7. 待核验清单

1. `getLastEvent`、`mapState --action set` 的实际返回形态未实测；若后续要开放，先补实测再进白名单。
2. `route --type walking` 未实测，当前返回 400 `type_unverified`。
3. 长沙演示块无 MCP 锚点，路径与商圈边界未画；接入真实研判后应自动补齐（`amap3dOnReport` 重建）。
4. `amap-gui` 容器需使用者先在终端 `npm run amap:gui`；页面不会代为启动。
5. 高德底图与瓦片归因「© 高德地图（AutoNavi）」需在录屏画面中保持可见（当前在 3D 视图左下角）。

## 8. 第 8 阶段新增：商业决策台（2026-12-04）

| 能力 | 落点 | 验收口径 |
|---|---|---|
| 商业决策台默认态 | 首屏 `#bizBoard`：三卡（门店选址分 / 商圈韧性 / 应急经营预案）+ 长沙三选点对比 + 预设按钮 | 首访为空台，不自动跑研判、不摆占位数字；点预设才进入四阶段流水线；无「证据不足 / 尚未研判」字样 |
| 三选点对比 | `#bizCompare` 读 `data-amap-demo` 的三个实测选点（五一广场 / 洋湖 / 梅溪湖，含枢纽坐标与采集时间） | 点位、枢纽、采集时间来自高德 MCP 实测；评分逐点研判后追加，未研判的点只显示坐标、来源与时间 |
| 三卡证据行 | `bizEvidenceLine()` → 来源 · 采集时间 · 数据模式 · 「本项目自算」 | 每个数值都带证据行；评分缺失时只写覆盖比例，绝不写 0 分；平台自带评分只登记不入分 |
