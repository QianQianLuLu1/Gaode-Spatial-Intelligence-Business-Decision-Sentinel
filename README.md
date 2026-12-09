# 高德空间智能商业决策哨兵

一个产品、两种模式：`/` 是选址工作台，`/demo` 是三维地球演示。两者共用 `app/src/domain/site` 的同一套判定，同一个演示任务在两种模式下必须给出同一个结论。旧 2026-12-05 单页归档在 `/legacy`，只作回滚对照。

应用用于信息展示、演示与研究辅助，不提供实时预警或生产级服务保障。天气、灾害和卫星图层取决于上游数据可用性；冻结样例保留原始采集时间，不应作为当前观测或真实决策依据。

## 当前入口

| 路径 | 内容 | 打开方式 |
|---|---|---|
| `/` | 302 → `/workbench/` | `node serve.mjs` 后访问 `http://127.0.0.1:8787/`；或静态部署（见下） |
| `/workbench/` | 选址工作台：任务列表、候选判定、证据链、高德 3D 地图、报告 | 同上；需先 `npm run workbench:build` |
| `/demo` | 演示模式：三维地球、8 城信标、长沙三选一展签、地图证据 | 同上 |
| `/legacy` | 2026-12-05 旧单页只读归档 | 同上，不建议日常使用 |

**无后端静态部署（当前推荐）**：工作台与演示页不依赖任何服务器，`GE_STATIC=1` 构建后可托管到 GitHub Pages / Vercel 等任意静态主机；`.github/workflows/deploy.yml` 在 push `main` 时会自动构建并尝试发布 GitHub Pages（是否已启用 Pages、是否已对外可访问，以仓库设置与实际访问为准）。高德 Key 由使用者在页面「设置 → 高德密钥」填入（仅存本机 localStorage），未配置时如实降级、不带数据。

```powershell
npm install
npm --prefix app run build      # 构建工作台与演示到 workbench/
npm start                       # http://127.0.0.1:8787/
npm run offline:build           # 单文件演示离线包，file:// 双击可开
```

当前能力：

- **工作台**：长沙咖啡/茶饮两个路由、1–3 候选、硬门槛（1,000 m 内同类门店：咖啡 12 家 / 茶饮 10 家）与证据缺失判定、六段报告；判定时钟统一走 `evaluateTask`。
- **演示**：Canvas 纹理地球 + 8 城信标；长沙三选一聚合信标可点选，右侧展签给出 `go / supplement / drop`；高德地图作为证据视图在线加载。
- **跨视图一致**：演示任务用 `asOf` 固定 `2026-12-03`，工作台与演示页结论由 `demo-parity.spec` 硬校验；模拟 2026-12-20 仍为 `go / supplement / drop`。
- **离线包**：`work/build-offline.mjs` 只把演示模式内联成单 HTML，`file://` 零外联；离线时不加载在线地图，页面如实提示。

验收命令见下文“验证与构建”。旧页的历史能力与配置保留在归档章节，不再作为当前产品承诺。

## 旧页核心能力（归档，2026-12-05）

- **三维地球与日地视角**：展示 193 个首都的名称与经纬度，并为北京、东京、新加坡、巴黎、伦敦、纽约、里约、悉尼提供城市展签、天气和汇率。支持地球自转、缩放、城市定位、太阳与公转轨道演示。
- **中国全境板块**：与「精选八城」「全球首都」并列的第三板块，覆盖 34 个省级行政中心（23 省省会、5 自治区首府、4 直辖市、香港、澳门），沿用同一套城市展签、天气、汇率与信标机制，支持按大区筛选与搜索。城市清单只有一份内联数据（`data-china-cities`），离线样例逐城冻结可回放。
- **气候风险工具箱**：提供极端温度、空气质量、洪涝、气旋、地震、野火、灾害事件七类风险工具，以及 SDG 国家背景和源健康状态接口。响应统一携带证据、来源、时间、数据模式和免责声明。
- **多智能体研判**：按“规划 → 工具调用 → 证据校验 → 风险简报”执行，默认覆盖七类灾种与 SDG 背景。综合等级只采用已评级且有明确等级的风险项；证据不足不等同于低风险，SDG 背景不参与城市评级。
- **上帝视角**：在主版本中以 Cesium 影像地球叠加卫星、灾害、气象、交通等图层，并提供视觉风格切换、航线巡检与座舱跟随等视角能力。该功能需要 WebGL2，部分图层由浏览器直接访问上游。
- **高德 3D 商业视图与商业覆盖物**：并列的第三种视图，底图来自高德 JS API 2.0。切换三个板块时自动定位（精选八城→北京、世界首都→伦敦、中国全境→长沙，有选中城市优先），并按「证据 → 覆盖物」映射画出 POI、竞品、行政区边界、商圈边界、可达半径、路径、门店详情与点位密度热度；没有几何就只记缺口，不给分、不画热度。图例常驻地图，逐项显示来源、时间与数据模式，可单独开关。
- **多语言与可访问性**：支持阿拉伯文、中文、英文、法文、俄文、西班牙文；阿拉伯文自动启用 RTL。支持键盘操作、状态播报、减少动效偏好和风险的颜色／形状／文字三重编码。
- **结果留存与导出**：研判档案、信标风险标记和简报保存在本机浏览器，可复制、下载或打印简报；上帝视角的图层与视角状态可生成 `#ge_share=` 分享链接复原。

## 历史主版本与旧离线预览（归档）

| 项目 | 旧页主版本 | 旧单 HTML 预览版 |
|---|---|---|
| 入口 | `legacy/index-2026-12-05.html`（`/legacy`），必须经本地服务器打开 | `offline-preview/高德空间智能商业决策哨兵-离线预览.html`（`npm run legacy:build:preview` 生成，仓库不跟踪） |
| 打开方式 | `node serve.mjs` 后访问 `http://localhost:8787` | 可直接以 `file://` 打开，也可经 HTTP 打开 |
| 渲染 | Three.js `WebGPURenderer` 优先；失败后尝试 WebGL2，最终回退 `WebGLRenderer` | 构建时内联 `three.module.js` 的 WebGL 构建，不使用 WebGPU |
| 大气与晨昏线 | TSL 节点材质优先，GLSL 兜底 | 使用预览版内联 WebGL 构建与 GLSL 路径 |
| 数据与接口 | 在线访问真实上游；离线模式重放 `data/samples/` | `file://` 恒用内联冻结样例；HTTP 下先探测主版本 `/api/health` |
| HTTP 预览行为 | 由本地服务器提供全部 `/api/*` | 识别到主版本服务器后，`/api/*` 通过 `RAW_FETCH` 透传真实服务器，**包括 `/api/llm/*`**；探测失败则使用内联样例与本地 LLM 语义 |
| 上帝视角 | 支持，需 WebGL2 | 不包含 |
| 维护方式 | 旧页源码入口（只读归档） | `work/legacy/build-standalone.mjs` 的生成产物，不手工编辑 |

预览版内联天气、汇率、气候和 LLM 的真实核心代码，以及冻结样例和 SDG 快照。它只替换数据来源，不放宽参数校验、白名单或风险契约。纯静态托管若没有可识别的主版本健康接口，会自动使用内联样例；未覆盖的数据源返回不可达，不伪造观测。

主版本无 LLM 密钥或上游调用失败时，会明确降级到本地规则规划器。预览版经 HTTP 连接主版本时，LLM 行为由真实服务器及其密钥配置决定，不能据此断定预览版始终使用本地规划。

## 旧页的三种视图（归档）

| 视图 | 开关 / 入口 | 依赖 | 默认 | 边界 |
|---|---|---|---|---|
| Three.js 主地球 | 默认视图 | 浏览器 WebGPU / WebGL | 开 | 纯本地 `vendor/`，不依赖任何 CDN |
| 高德 3D 商业视图 | 设置面板「高德 3D 商业视图」（`earth.amap_jsapi_3d`）+「GLCustomLayer 叠加」（`earth.amap_glcustom`） | 高德 JS API 2.0；`AMAP_JSAPI_KEY` + 服务端安全密钥；`serviceHost` 代理 | 关 | 仅 HTTP 主版本；`--offline` / `GE_OFFLINE=1` / `?offline=1` 不加载在线底图；`file://` 单文件预览下开关强制置灰 |
| Cesium 上帝视角 | 设置面板「上帝视角」（`earth.godseye`） | WebGL2 | 关 | 主版本可用，预览版不包含；部分图层由浏览器直连上游 |

三者互斥：进 3D 商业视图会先退上帝视角，进上帝视角会先退 3D 商业视图，主舞台 HUD 与城市展签面板在 3D 视图激活时整体让位（退出走视图内按钮）。GLCustomLayer 是共享 WebGL 上下文的实验增强，因面板让位需在进入 3D 前预设。

## 七个可核验亮点

1. 证据不足不等于低风险：硬门槛 `unknown` 直接 `supplement`，低覆盖 / 高代理 / 样例过旧同样降置信，单元测试见 `app/src/__tests__/evaluate-site.spec.ts`。
2. 跨视图同一结论：`demo-parity.spec.ts` 硬断言演示页与工作台三候选一致，冻结 `asOf` 下模拟未来不漂移。
3. 演示离线包零外联：`work/check-offline-demo.mjs` 对 `file://` 实测 12 项，断言无外链、零 pageerror。
4. GCJ-02 与审图号合规：底图归因「© 高德地图（AutoNavi）」常驻，审图号状态如注未核实（[MAP-COMPLIANCE-NOTES.md](MAP-COMPLIANCE-NOTES.md) 第九节）。
5. serviceHost 安全密钥不出前端：`/_AMapService/*` 白名单限定 `/v3|v4/`，客户端无法覆盖 `jscode`（[SECURITY.md](SECURITY.md) 第七节）。
6. Key 边界：当前产品由使用者在页面填入，只存本机 `localStorage`，不进源码、构建产物与 ZIP；服务端代理通道（`/_AMapService`、`/api/amap/*`）被启用时才从环境变量读；缺失即 `unreachable`。
7. 一套域层：路由、判定、成本、报告与时钟只在 `app/src/domain/site` 一份实现，工作台与演示页共用；旧页 193 首都 / 34 板块 / Cesium / 6 语 / 九步智能体已归档到 `legacy/`，不在当前承诺内。

## 快速开始

要求 Node.js 22 LTS（最低 20.19；Vite 8 与工作台依赖均按此基线）。首次运行先 `npm install`，再构建工作台，最后启动服务器。

```bash
# 在项目根目录执行
npm install
npm --prefix app run build      # 产物到 workbench/（工作台 + 演示双入口）
npm start                       # http://127.0.0.1:8787/
# 或 npm run workbench:build
```

Windows 可双击 `start.bat`，macOS / Linux 可执行 `./start.sh`。服务器只监听 `127.0.0.1`，默认端口 8787，可用 `PORT` 覆盖。

打开后：

- `http://127.0.0.1:8787/` → 工作台；
- `http://127.0.0.1:8787/demo` → 演示模式；
- `http://127.0.0.1:8787/legacy` → 旧页只读归档。

单文件演示离线包：

```powershell
npm run offline:build
# 产物：offline-preview/高德空间智能商业决策哨兵-演示离线版.html
```

双击 `file://` 打开即可，零外联；离线时不加载在线地图，页面会提示用 `node serve.mjs` 查看。历史旧页离线包 `offline-preview/高德空间智能商业决策哨兵-离线预览.html` 仅作归档，不再作为主交付。

### 选址工作台（`/workbench/`）

商业化 MVP 的第一垂直切片是当前主入口，Vue 3 + Vite 构建到 `workbench/`。覆盖长沙咖啡/茶饮、员工店/商场店两类路由、1–3 候选、硬门槛判定、证据链、高德 3D 地图与固定 6 段报告。`/demo` 演示页与它共用域层判定。

```bash
npm --prefix app run build   # 构建到 workbench/
npm start                    # 打开 http://127.0.0.1:8787/workbench/
```

页面顶栏可切换「实时采集 / 演示数据」；默认实时。三组高德 Key 在页面「设置 → 高德密钥」填入，只存本机；静态部署按高德官方 `securityJsCode` 纯前端通道配置（`app/src/map/config.ts` 的 `local` 通道），`serve.mjs` 的 `/_AMapService` 代理仅作本地兼容（`proxy` 通道）。实现细节、判定口径与真实数据边界见 [app/README.md](app/README.md)。

验收命令：

```bash
npm run check:workbench        # 工作台全量单测（47 文件 / 226 项，以运行输出为准）+ 页面/JSAPI/密钥门禁
npm run check:workbench:live   # Edge 无头浏览器 + 真实高德/气候采集（需先启动服务）
```

### 高德 Key 的申请与配置（必须人工完成）

三个 Key 只能由使用者本人在高德开放平台控制台申请，**申请与配额审批都不在本仓库内完成**，代码也不代为注册。无后端架构下，Key 在页面顶栏「设置 → 高德密钥」填入，只存本机浏览器 localStorage（键 `sentinel.amap-keys.v1`），不进源码、不进构建产物、不写文档或截图：

| Key | 用途 | 配置位置 |
|---|---|---|
| JSAPI Key（Web 端） | JS API 2.0 地图渲染（浏览器可见，属公开标识） | 页面设置页 → localStorage |
| JSAPI 安全密钥 | 2021-12-02 后申请的 Key 必配；无后端下经 `securityJsCode` 前端配置（高德官方纯前端通道） | 同上 |
| Web 服务 Key | REST 采集（地理编码、周边检索、步行路径），随请求暴露给浏览器 | 同上；请配额白名单 + 演示后重置 |
| `AMAP_KEY` / `AMAP_SECURITY_KEY` | `amap-gui` 容器（CLI / GUI 本地验证，可选） | 本机 Shell 环境或 `.env` |

未配置 Key 时采集与地图如实降级：REST 调用返回 `unreachable` 且不带数据，3D 视图不加载在线底图，页面按缺省状态记录，不做占位值。**安全边界与通道推荐**：静态托管（`local` 通道）下 Web 服务 Key 与安全密钥必然随请求暴露给浏览器，设置页标注原因码 `KEY_EXPOSED`；正式部署与多人使用推荐 `proxy` 通道（`node serve.mjs` 注入 `__GE_AMAP_JSAPI__` + `/_AMapService/*`），Key 不进浏览器，REST 槽标 `PROXY_SAFE`。无论哪种通道都应设配额上限、Referer 白名单，演示结束后重置（详见 [ENVIRONMENT.md](ENVIRONMENT.md) 3.3 节）。

高德空间事实经浏览器直调 Web 服务 REST API 进入工具链（`restapi.amap.com/v3`，共 **12** 个工具：地理编码、逆地理、周边检索、关键字检索、多边形检索、POI 详情、输入提示、步行路径、驾车路径、距离矩阵、天气实况、行政区边界），工具名保留 MCP 口径（`maps_geo`、`maps_regeocode`、`maps_around_search`、`maps_text_search`、`maps_polygon_search`、`maps_place_detail`、`maps_input_tips`、`maps_direction_walking`、`maps_direction_driving`、`maps_distance`、`maps_weather`、`maps_district_search`）并在前端归一化响应形状；返回统一带四态 `data_mode`（`realtime` / `cached` / `frozen-sample` / `unreachable`），REST 直调成功一律 `realtime`。未配置 Key、Key 平台不匹配或上游不可达时如实返回 `unreachable` 且不带数据，不伪造观测。旧服务端 MCP 代理（`/api/amap/*`，15 项白名单）保留在 `serve.mjs` 兼容通道，静态部署不依赖它。设置面板里的 6 个 `earth.amap_*` 开关只存在于旧页 `legacy/index-2026-12-05.html`，当前工作台与演示页不读取它们。详见 [AGENTS.md](AGENTS.md) 与 [DATA_SOURCES.md](DATA_SOURCES.md) 第九节。

高德开发工具为可选能力，`amap-gui` 只用于本地容器验证，不是浏览器运行时依赖：

**高德 3D 商业视图（2026-12-01，旧页归档能力）**：除 Three.js 主地球与 Cesium 上帝视角外，新增并列的第三种视图，基于高德 JS API 2.0（`viewMode:'3D'`）。开关为 `earth.amap_jsapi_3d`（默认关）与 `earth.amap_glcustom`（GLCustomLayer 叠加，默认关）。JSAPI 的 Web端 Key 由 `serve.mjs` 在响应主版本页面时运行期注入，安全密钥只在服务端拼进 `/_AMapService/*` 的 `jscode`，前端永不可见（详见 [SECURITY.md](SECURITY.md) 第七节）。可切换标准 / 卫星 / 路网 / 3D 楼块 / 实时路况 / 点位密度热力图层；城市坐标一律经 `coord.mjs` 转 GCJ-02 后进入。视图激活时整屏接管，主舞台 HUD 与城市展签面板让位（退出走视图内按钮）；GLCustomLayer 因面板让位需在进入 3D 前预设。`--offline`、`GE_OFFLINE=1`、`?offline=1` 不加载在线底图；`file://` 单文件预览版不注入配置、不内联加载器，开关置灰禁用。底图归因「© 高德地图（AutoNavi）」，审图号未核实（见 [MAP-COMPLIANCE-NOTES.md](MAP-COMPLIANCE-NOTES.md) 第九节）。

```bash
npm run amap:cli    # 查看 amap-gui 官方帮助
npm run amap:gui    # 启动本地 Electron 地图容器
```

GUI 需要当前 Shell 中存在 `AMAP_KEY` 与 `AMAP_SECURITY_KEY`。Node ≥20.6 可用 `node --env-file=.env node_modules/@amap-lbs/amap-gui/dist/cli/index.js start` 加载本地凭证；低于 20.6 的旧版 Node 需在本机 Shell 配置环境。`amap-gui` 本身未确认会自动读取项目 `.env`。该工具为可选本机验证手段，版本以 `npm ls @amap-lbs/amap-gui` 输出为准，不进入浏览器运行时与交付物。

五分钟操作步骤见 [QUICKSTART.md](QUICKSTART.md)；完整环境、接口和部署边界见 [ENVIRONMENT.md](ENVIRONMENT.md)。

## 在线演示与提交材料（形式 B）

在线演示地址：**本轮不部署在线实例**，以公开源码仓库代替部署地址：`https://github.com/QianQianLuLu1/Gaode-Spatial-Intelligence-Business-Decision-Sentinel`。该仓库只承载源码与文档，本地用 `npm start` 运行；仓库内 `deploy.yml` 会在 push `main` 时尝试发布 Pages，但**不把任何未经实际访问验证的地址写成在线实例**。

| 提交材料 | 状态 | 位置 |
|---|---|---|
| 作品方案文档（≥800 字，官方四段目录） | 就绪（Markdown 为唯一事实源，`.docx` 为同内容导出） | [submission/作品方案文档.md](submission/作品方案文档.md)、[submission/作品方案文档.docx](submission/作品方案文档.docx) |
| 可运行作品 | 一个产品、两种模式：`/` 工作模式 + `/demo` 演示模式 + 演示离线版；离线版为本地构建物（`npm run offline:build`），按 `.gitignore` 不入库；在线实例未部署，源码见上方的 GitHub 仓库地址 | 本文「快速开始」 |
| 操作录屏（≤5 分钟，mp4/mov） | 脚本 v3 就绪，**录屏待实拍** | [submission/录屏脚本.md](submission/录屏脚本.md) |
| 符合性声明 | 事实已按 2026-12-08 代码现状重写，**待填 4 项主体信息并签署**；签署后此处指向签署版 | [submission/符合性声明.md](submission/符合性声明.md) |

## 旧页渲染与兼容性（归档）

> 以下渲染链只存在于 `legacy/index-2026-12-05.html`。当前 `/` 工作台与 `/demo` 演示页不使用 WebGPU 渲染器，也不做这套降级。

主版本渲染器按以下顺序尝试：

1. 浏览器支持 `navigator.gpu` 且初始化成功时，使用 Three.js `WebGPURenderer`。
2. WebGPU 不可用时，尝试以 WebGL2 上下文运行 `WebGPURenderer` 的 `forceWebGL` 模式。
3. 仍不可用时，回退到传统 `WebGLRenderer`；全部失败则显示明确错误。

大气光晕与晨昏线在 TSL 可用时使用节点材质，否则使用 GLSL 材质。WebGPU 是否可用取决于浏览器、操作系统、显卡和驱动，不能只凭浏览器版本判断。

建议使用 Chrome / Edge ≥ 111、Firefox ≥ 115 或 Safari ≥ 17。上帝视角另需 WebGL2；实验性语音问答另需 WebRTC 与麦克风权限，当前注册 21 个语音工具。桌面宽度 ≥ 1024px 时采用全屏星空舞台与右侧悬浮面板，窄屏使用上下布局。

## 旧页设置与本地存储（归档）

> 本节仅对 `legacy/index-2026-12-05.html` 生效。当前工作台与演示页的设置只有中/英切换（`app/src/components/SettingsDialog.vue`），不读写 `earth.*` 存储键。

设置面板提供以下旧页选项：

| 设置 | 可选值 |
|---|---|
| 分辨率 | 50% / 75% / 100% / 125% |
| 目标帧率 | 不限制 / 30 / 60 / 120 FPS |
| 大气光晕 | 开 / 关 |
| 黄昏线 | 开 / 关 |
| 显示太阳 | 开 / 关；只控制太阳本体，不改变光照方向 |
| 上帝视角 | 开 / 关；主版本且支持 WebGL2 时可用 |
| 界面动效 | 开 / 关 |
| 玻璃质感 | 开 / 关；不支持 `backdrop-filter` 时锁定 |
| 浅色模式 | 开 / 关 |
| 高德能力总开关 | 开 / 关；开启只向执行智能体声明已安装的高德 Skill，前端不加载任何 Skill 代码 |
| 位置服务 Skill / 地图开发 Skill | 开 / 关；分别对应 `amap-lbs-skill 2.0.1` 与 `amap-jsapi-skill 1.1.1` |
| CLI / GUI 地图容器 | 开 / 关；声明本机 `amap-gui 1.0.3`，展开「CLI GUI 双屏对照」面板 |
| 高德 3D 商业视图 | 开 / 关；仅 HTTP 主版本可用，单文件预览与离线模式禁用 |
| GLCustomLayer 叠加 | 开 / 关；实验增强项，默认关闭 |

设置面板里的 6 个高德开关（`earth.amap_master`、`earth.amap_skill_lbs`、`earth.amap_skill_jsapi`、`earth.amap_skill_android`、`earth.amap_skill_ios`、`earth.amap_cli_gui`）**默认全部关闭**，其中 Android / iOS 两行未安装、不读写存储、固定置灰；另有视图级两键 `earth.amap_jsapi_3d`、`earth.amap_glcustom`，同样默认关闭。`file://` 单文件预览下上述开关统一强制置灰（CLI / 3D / GLCustom 直接 `disabled`），`--offline` 时 3D 视图不加载在线底图。开关只表示「向执行智能体声明或推荐」，不改变数据链路：MCP 通道常驻，是否在线取数由服务端配置与 `--offline` 决定，与这几个开关无关。

设置存储使用物理 `localStorage` 的 `earth.*` 前缀，例如 `earth.res`、`earth.fps`、`earth.atmo`、`earth.term`、`earth.sun`、`earth.godseye`、`earth.anims`、`earth.glass`、`earth.light`；语言选择使用 `earth.lang`。上帝视角与智能体另有会话与偏好键，同样带 `earth.` 前缀：`earth.ge_style`、`earth.ge_starlink`、`earth.ge_radar_alpha`、`earth.ge_imagery_date`、`earth.ge_route_kind`、`earth.ge_cockpit`、`earth.ge_detect`、`earth.ge_tour`、`earth.ma_provider`、`earth.ma_tts`，以及承载研判档案的 `earth.ma_profiles`。隐私模式或存储配额异常时静默跳过持久化。清除站点数据可重置设置、分享用图层状态与研判档案。

## 目录结构

```text
.
├── legacy/index-2026-12-05.html       旧页只读归档（/legacy）
├── serve.mjs                          本地静态服务、API 代理、健康检查与样例重放
├── start.bat / start.sh               跨平台启动脚本
├── package.json                       scripts、Node 版本与高德 GUI 开发依赖
├── .env.example                       环境变量空值示例
├── .gitignore                         本地状态、环境与日志忽略规则
├── offline-preview/                   单文件离线包：演示离线版（新）+ 旧页预览（历史）
├── app/                               选址工作台 Vue 3 源码（独立 Vite 工程）
├── workbench/                         工作台构建产物，由 serve.mjs 托管到 /workbench/
├── submission/                        参赛提交材料：方案文档、录屏脚本、符合性声明
├── docs/                              项目文档：商业决策、市场调研、产品、参赛与文档索引
├── vendor/                            本地第三方运行时与供应链基线
├── src/locales/                       六语 JSON 与 resources.generated.js
├── data/climate/                      SDG 指标快照
├── data/samples/                      冻结样例、manifest、上游格式快照与 data/samples/amap/（15 项高德样例）
├── supabase/functions/                weather / rates / climate / llm / amap 代理与 shared 共享核心
├── work/                              校验、构建、录制与打包工具，及能力清单类文档
├── work/scratch/                      一次性脚本留档，不入门禁（见 work/scratch/README.md）
├── Dockerfile / docker-compose.yaml   可选容器构建示例
├── README.md                          项目入口
├── QUICKSTART.md                      五分钟上手
├── ENVIRONMENT.md                     环境、接口与部署边界
├── AGENTS.md                           工程说明
├── SECURITY.md                        密钥与安全边界
├── DATA_SOURCES.md                    数据源、许可与归因
├── LICENSE-NOTES.md                   第三方许可与资产变更记录
└── MAP-COMPLIANCE-NOTES.md            底图地理数据说明
```

当前目录是 Git 仓库：分支 `main`，远端 `origin` 指向 `https://github.com/QianQianLuLu1/Gaode-Spatial-Intelligence-Business-Decision-Sentinel`（以 `git remote -v` 实跑为准），`.gitignore` 已受跟踪并忽略 `.env`、`*.log`、`work/ui-audit-*/`、本地 Agent 状态目录（含 `.clawhub/`、`skills/`）与 `node_modules/`。提交历史、tracked 范围与可恢复性一律以 `git log`、`git ls-files`、`git check-ignore` 的实际输出为准，不在本文固定。仍未建立 `.gitattributes`，当前也没有 Supabase 本地配置（`supabase/config.toml`）与 `work/gui/`。忽略规则不等于密钥保护已经完成，提交前仍需核对 `git status` 与 `git diff --staged`。

## 验证与构建

`package.json` 的 scripts 是当前命令权威：

```bash
npm start                 # node serve.mjs
npm run start:offline     # node serve.mjs --offline
npm run validate          # check-build + check-demo-data + check-docs（只跑当前产品链路）
npm run check:build       # 工作台/演示产物 16 项
npm run check:demo-data   # 演示数据源与生成物 0 漂移
npm run check:docs        # docs/文档索引.md 相对链接 0 断链
npm run check:vendor      # 本地依赖 SHA-256 与孤儿文件检查
npm run check:offline:demo # 演示单文件离线包（file:// 实测 12 项）
npm run check:backend     # 后端确定性回归
npm run check:climate     # 不访问上游的气候单元检查
npm run check:llm         # 不调用真实密钥的 LLM 单元检查
npm run check:business    # 旧页商业模型纯计算单测（历史口径，非当前判定）
npm run workbench:build   # 构建选址工作台到 workbench/
npm run workbench:test    # 工作台 47 文件 / 226 项单元/组件/流程测试
npm run check:workbench   # 工作台测试 + 页面/JSAPI/密钥门禁
npm run check:workbench:live # 真实高德/气候数据的浏览器验收
npm run pack              # 生成分发 ZIP（先以 --dry-run 人工复核清单）
```

旧页（`legacy/`）历史资产命令统一加 `legacy:` 前缀，具体见 `work/legacy/README.md`：

```bash
npm run legacy:build:preview  # 旧页单 HTML 预览
npm run legacy:check:offline  # 旧页离线 154 断言
npm run legacy:check:html     # 旧页脚本语法 + 路径不变量
npm run legacy:locales:check  # 旧页 6 语完整性
npm run legacy:check:gui      # 旧页浏览器审计
```

`build:preview`、`check:offline`、`locales:*`、`check:i18n`、`sample:data` 保留为弃用别名，等价于对应 `legacy:*`；新文档只写 `legacy:*`。

其他常用检查：

```bash
node work/legacy/fix-china-boundary.mjs --check
node work/legacy/build-standalone.mjs --check
node work/legacy/build-sample-data.mjs --check
node work/fetch-climate-data.mjs --check
node --test work/check-pack.mjs
```

`npm run validate` 等价于 `node work/check-build.mjs && node work/extract-demo-data.mjs --check && node work/check-doc-index.mjs`，只覆盖当前产品链路与文档索引，不再调用旧页 6 语检查。`legacy:check:html` 会检查旧页内联脚本语法、markup 不变量，以及 `AGENTS.md` 和检查器发现的本机命令文档中的路径；它**不遍历全部 Markdown**，其他文档的链接与路径仍需单独核对。

测试数量、文件数、产物大小等易漂移信息一律以相关命令的实际输出为准。浏览器调试入口包括 `?ge_debug`（暴露 `window.__GE` 与自检面 `window.__GE_TEST`）、`?ma_debug`（暴露 `window.__MA`，含 `selfTest()`）和 `window.__earthI18n.selfTest()`；静态检查不代表浏览器功能验收。

## 可选分发 ZIP

只预览清单与预计大小，不写入文件：

```bash
node work/pack.mjs --dry-run
```

文件清单、原始体积和压缩后大小以该命令输出为准。打包器会检查必需文件、疑似密钥、体积上限与 ZIP CRC，但这些检查不能替代人工复核。正式 `npm run pack` 会写出压缩包：`.git/`、`node_modules/`、环境文件（保留 `.env.example`）与本地 Agent 状态目录（`.mimosa/`、`.qoder/`、`.zcode/`、`.clawhub/`、`skills/`）由排除规则自动跳过，但日志、PDF/PPTX 和 `work/ui-audit-*` 一类审计目录不在其中，执行前必须人工审查完整清单；未完成复核前只运行 `--dry-run`。

## 文档索引

- [QUICKSTART.md](QUICKSTART.md)：`/` 工作模式、`/demo` 演示模式、演示离线包、常用检查与故障。
- [ENVIRONMENT.md](ENVIRONMENT.md)：环境变量、端口、接口、依赖、数据目录和部署边界。
- [AGENTS.md](AGENTS.md)：工程架构与开发约定。
- [docs/文档索引.md](docs/文档索引.md)：项目文档索引（商业、调研、验收）。
- [商业化决策与开发指南](docs/商业/商业化决策与开发指南.md)：商业化决策与开发优先级（商业口径主文档）。
- [市场调研报告-2026-12-05](docs/商业/市场调研报告-2026-12-05.md)：市场、竞品、许可成本与定价验证（含来源表）。
- [SECURITY.md](SECURITY.md)：密钥处理、本地服务与分发安全。
- [DATA_SOURCES.md](DATA_SOURCES.md)：逐源数据、许可、归因和密钥模型。
- [LICENSE-NOTES.md](LICENSE-NOTES.md)：第三方许可与资产变更记录。
- [MAP-COMPLIANCE-NOTES.md](MAP-COMPLIANCE-NOTES.md)：底图地理数据整改与检查边界。
- [vendor/VENDORS.md](vendor/VENDORS.md)：本地第三方依赖版本与校验方式。
- [offline-preview/README.md](offline-preview/README.md)：单 HTML 预览版的运行模式与边界。
- [work/AMAP-CAPABILITY-MATRIX.md](work/AMAP-CAPABILITY-MATRIX.md)：高德能力 → 当前落点 → 缺口 → 优先级台账（唯一能力口径）。
- [work/AMAP-LOCA-API-CHECK.md](work/AMAP-LOCA-API-CHECK.md)：LOCA 2.0 官方接口核对依据。
- [supabase/functions/weather/README.md](supabase/functions/weather/README.md)：天气代理模块说明。
- [supabase/functions/rates/README.md](supabase/functions/rates/README.md)：汇率代理模块说明。
- [submission/作品方案文档.md](submission/作品方案文档.md)：参赛作品方案（Markdown 为唯一事实源）。
- [submission/录屏脚本.md](submission/录屏脚本.md)：操作录屏分镜与台词。
- [submission/符合性声明.md](submission/符合性声明.md)：符合性声明事实源（待填主体信息并签署）。

过程性的计划、验收记录与会话看板不入库（见 [AGENTS.md](AGENTS.md)「验证范围」末条）；需要复核时以对应检查命令的实际输出与 `git log` 提交记录为准（当前仓库未打 tag）。
