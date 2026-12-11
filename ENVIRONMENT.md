# 环境、接口与部署边界

本文说明高德空间智能商业决策哨兵当前的本机运行环境、配置、接口、依赖、数据目录和部署限制。项目入口见 [README.md](README.md)，操作步骤见 [QUICKSTART.md](QUICKSTART.md)。

## 1. 当前环境事实

- 应用根目录就是本文件所在目录。
- 产品为统一入口双模式：`/` → `/workbench/`（Vue 3），默认选址工作台；演示模式是同一入口的 `?mode=demo`。构建产物在 `workbench/`（单入口），离线演示包在 `offline-preview/`。2026-12-05 旧页、`/legacy` 路由与 `work/legacy/` 脚本已于 2026-12-09 删除。
- 当前目录是 Git 仓库：分支 `main`，远端 `origin` 指向 `https://github.com/QianQianLuLu1/Gaode-Spatial-Intelligence-Business-Decision-Sentinel`，`.gitignore` 已受跟踪。没有 `supabase/config.toml` 等 Supabase 本地配置文件，也未建立 `.gitattributes`；提交数与 tracked 文件数以 `git log`、`git ls-files` 输出为准。
- `package.json` 登记开发依赖 `@amap-lbs/amap-gui@1.0.3`、`playwright-core`；工作台依赖在 `app/package.json`。构建工作台需先执行 `npm install` 与 `npm --prefix app install`。
- 当前没有 `work/gui/`。新入口 GUI 基线由 `work/gui-audit-app.mjs` 生成。
- 当前未部署公网服务。本地服务器只监听 `127.0.0.1`，不监听所有网卡。

| 项目 | 当前要求或边界 |
|---|---|
| Node.js | ≥ 20.19（推荐 22 LTS）；使用原生 `fetch`、`AbortSignal.timeout`、`http`、`fs`、`path` 等模块 |
| 操作系统 | Windows / macOS / Linux；分别提供 `start.bat` 与 `start.sh` |
| 浏览器 | 建议 Chrome / Edge ≥ 111、Firefox ≥ 115、Safari ≥ 17 |
| 三维渲染 | 演示模式用 Three.js WebGL 纹理地球；工作台地图用高德 JS API 2.0（需 WebGL） |
| 演示离线包 | 单 HTML 内联演示入口，不使用 WebGPU，不加载在线地图；工作台需服务器 |
| 网络 | 在线功能需访问相应上游；服务端离线模式不覆盖浏览器直连图层 |
| 语音问答 | 实验性功能，另需 WebRTC 与麦克风权限，推荐桌面 Chrome / Edge |

## 2. 端口与启动

| 用途 | 默认端口 | 说明 |
|---|---:|---|
| 主版本本地服务器 | `8787` | 通过 `PORT` 覆盖；只绑定 `127.0.0.1` |
| 高德地图 GUI | 动态 | `amap-gui status` 返回实际端口；只使用环回地址 |
| 单 HTML 演示离线包 | 无 | `file://` 不监听端口；工作台仍需本地服务器 |
| 气候 / LLM 集成检查 | `8899` | 对应检查脚本内部子进程使用 |

```bash
# 当前主入口
npm --prefix app run build   # 构建统一入口到 workbench/
node serve.mjs               # http://127.0.0.1:8787/ → /workbench/

# 单文件演示离线包
npm run offline:build

# 服务端代理使用冻结样例
node serve.mjs --offline
npm run start:offline

# 更换端口
PORT=8791 node serve.mjs

# 健康检查
curl http://localhost:8787/api/health
```

Windows 可双击 `start.bat`，macOS / Linux 可执行 `./start.sh`。启动脚本会检查 Node 版本，就绪后打开 `http://localhost:<port>`。

`Dockerfile` 与 `docker-compose.yaml` 仅作为构建示例保留。当前服务器绑定容器内环回地址，Docker 端口发布不能直接使其从宿主机访问；容器化不是已验证的本机访问路径。

## 3. 环境变量

### 3.1 本地服务器与共享核心

所有变量均可选。`serve.mjs` 启动时会读取本目录的 `.env`（若存在），仅填充进程环境中尚未定义的变量；`GE_NO_ENV=1` 可跳过加载。`.env.example` 只提供空值模板。

| 变量 | 当前作用 | 默认或未配置时 |
|---|---|---|
| `PORT` | 本地服务器端口 | `8787` |
| `ALLOWED_ORIGIN` | 天气、汇率、气候、LLM 核心的 CORS 允许来源；部署时应收紧为站点 Origin | `*` |
| `GE_OFFLINE=1` | 进程级样例模式，服务端代理不访问上游；等价 `node serve.mjs --offline` | 未设置，在线模式 |
| `GE_RECORD_SAMPLES=1` | 构建期录制公开上游响应到 `data/samples/`，并自动禁用密钥子源 | 未设置 |
| `GE_NO_ENV=1` | 跳过 `.env` 自动加载，用于确定性自测 | 未设置 |
| `GE_LICENSE_STATUS` | `/api/license` 与报告导出的商用许可状态：`verified` 才允许无水印商用导出，`demo` 只允许带演示水印，其他取值一律按 `unverified` 兜底 | `unverified`（报告强制水印且禁用商用导出口径） |
| `CLIMATE_FIRMS_MAP_KEY` | 服务端持有的 NASA FIRMS MAP_KEY，用于野火热点子源 | 未配置则跳过该子源 |
| `CLIMATE_WAQI_TOKEN` | 服务端持有的 WAQI token，用于空气质量备源 | 未配置则跳过该备源 |
| `LLM_PROVIDER` | `deepseek` / `glm` / `kimi` / `qwen` / `siliconflow` | `deepseek` |
| `LLM_API_KEY` | 所选服务商的 API Key，仅在服务端内存中用于上游调用 | 未配置则 `/api/llm/exchange` 返回 demo 语义 |
| `LLM_MODEL` | 指定 provider 白名单内的模型 | provider 默认模型；非法值回退默认 |
| `LLM_BASE_URL` | 服务端环境密钥场景的自定义公网 HTTP/HTTPS 网关 | provider 默认网关 |
| `SUPABASE_URL` | `.env.example` 中的占位变量，当前代码未读取 | 不生效 |
| `SUPABASE_ANON_KEY` | `.env.example` 中的占位变量，当前代码未读取 | 不生效 |
| `AMAP_MCP_WEB_SERVICE_KEY` | 高德 MCP / Web 服务 Key（回退链首选，**仅 `serve.mjs` 兼容通道**） | 未配置则 `/api/amap/*` 返回 `unreachable`；当前工作台用页面自填 Key，不读该变量 |
| `AMAP_WEBSERVICE_KEY` | `amap-lbs-skill` 原生 Web 服务 Key 变量（回退链第二优先） | 未配置则相关 LBS 调用不可用 |
| `AMAP_MCP_URL` | 覆盖 MCP Streamable HTTP 端点 | 默认 `https://mcp.amap.com/mcp`；非 https 公网地址被拒（`amap_endpoint_rejected`） |
| `AMAP_MCP_TIMEOUT_MS` | 单次上游超时毫秒，夹取 3000–30000 | `12000` |
| `AMAP_JSAPI_KEY` / `AMAP_KEY` | JS API Key，分别供 JSAPI Skill 与 GUI CLI 使用 | 未配置则地图无法加载 |
| `AMAP_SECURITY_JS_CODE` / `AMAP_SECURITY_KEY` | JS API 安全密钥，按服务端签名秘密处理 | 新版 Key 通常必须配置 |

`LLM_BASE_URL` 只影响使用服务端环境密钥的配置解析，且必须通过公网地址校验；用户自带密钥场景禁止自定义 base。它不是前端 API 地址，也不能替换天气、汇率、气候或 LLM 的同源 `/api/*` 端点。

页面 `?offline=1` 不是环境变量：它让本页 `/api/*` 请求携带 `x-ge-mode: mock`，只影响当前页面。上帝视角的浏览器直连图层不受该开关约束。

### 3.2 密钥边界

- 不要把真实密钥写入源码、文档、日志、样例或 `.env.example`。
- `.env` 由仓库 `.gitignore` 忽略，当前不受跟踪（可用 `git check-ignore -v .env` 复核）；但忽略规则不构成密钥保护边界——真实密钥仍严禁写入 `.env` 以外的任何文件，`.env.example` 只登记变量名，提交前必须核对 `git status` 与 `git diff --staged`。
- 气候服务端密钥只从环境变量读取，不提供界面填写入口；未配置时对应子源跳过，路由仍返回明确状态。
- 上帝视角的 FIRMS / OpenAI 密钥和智能体的用户密钥可由使用者在界面填写，保存在本机浏览器 `localStorage`，仅经请求头交给本地代理。代理不记录、不回传这些长期密钥。
- LLM 先通过 `/api/llm/exchange` 换取 30 分钟 HMAC 短期令牌，再以 Bearer 令牌调用 `/api/llm/chat`。服务端环境密钥与用户自带密钥是两条独立通道。
- 高德 JS API Key（`AMAP_KEY` / `AMAP_JSAPI_KEY`）会暴露给浏览器，必须配置域名/Referer 白名单、API 范围和配额。安全密钥按通道区分：**当前产品（无后端）** 走官方 `securityJsCode` 纯前端通道，浏览器必然持有；**服务端代理通道**（`/_AMapService/*`）由 `serve.mjs` 追加 `jscode`，此时不得进入前端。GUI 需要变量在当前 Shell 中生效；Node ≥20.6 可用 `--env-file=.env` 加载，Node 18 需在本机 Shell 配置环境。

### 3.3 两种通道与推荐口径

| 通道 | 判定依据 | Key 位置 | 设置页标注 | 适用 |
|---|---|---|---|---|
| `local`（静态托管） | 无 `__GE_AMAP_JSAPI__` 注入，Key 存本机 localStorage | 浏览器持有 JSAPI Key、安全密钥、Web 服务 Key | `KEY_EXPOSED` | 单人演示、无后端预览；**必须**配 Referer 白名单与配额，演示后重置 |
| `proxy`（服务端代理） | `serve.mjs` 注入 `__GE_AMAP_JSAPI__`（含 `serviceHost`） | 仅服务端环境变量 | `PROXY_SAFE` | **正式部署与多人使用推荐**；浏览器只拿代理地址，REST 也不经过页面 Key |

代理通道下本机设置页不必填 Web 服务 Key，填了也只在服务端生效；REST 槽会显示 `PROXY_SAFE` 而不是「未配置 Key」。切换通道只改服务端启动方式（`node serve.mjs` 注入配置），前端代码不需要改。

## 4. 本地接口

以下路径由 `serve.mjs` 提供。静态站点或 Edge 托管不会自动获得这些同源路径，部署时需另行映射或修改源码。

| 方法与路径 | 当前说明 |
|---|---|
| `GET /` | `302 → /workbench/`（统一入口）；`/demo`、`/demo/`、`/demo/index.html`、`/workbench/demo.html` 一律 301 到 `/workbench/?mode=demo`；`/index.html` 301 到 `/workbench/` |
| `GET /api/health` | 返回 `ok`、`service`、`mode`、`effective`、Node 版本、运行时长、样例城市与采集时间等；预览运行时用它识别主版本服务器 |
| `GET /api/license` | 许可状态出口（`status`、`canCommercialExport`）；前端据此决定商用导出是否可用，静态托管下探测失败按 `unverified` 处理 |
| `POST /api/report/pdf` | 服务端渲染六段报告 PDF，受许可门禁；**当前工作台不使用**（报告页用浏览器端 html2pdf.js 导出），仅本地/兼容场景保留 |
| `GET /api/weather?city=<id>` 或 `?lat=&lon=` | 天气代理；支持八城 id 或合法经纬度 |
| `GET /api/rates` | 以 CNY 为基准的汇率代理 |
| `GET /api/climate/heat` | 极端温度 |
| `GET /api/climate/air` | 空气质量 |
| `GET /api/climate/flood` | 洪涝流量预报，工作台展示但不评级 |
| `GET /api/climate/cyclones` | 活跃气旋 |
| `GET /api/climate/earthquakes` | 地震事件 |
| `GET /api/climate/wildfire` | 野火周界与可选热点 |
| `GET /api/climate/disasters` | 灾害事件聚合 |
| `GET /api/climate/sdg?country=<ISO>` | 本地 SDG 国家背景快照，不参与城市评级 |
| `GET /api/climate/status` | 数据源健康与熔断状态；不发上游请求，不返回风险等级 |
| `POST /api/llm/exchange` | 长期密钥换 30 分钟短期令牌；无密钥返回 demo 语义 |
| `POST /api/llm/chat` | OpenAI 兼容对话、tools 往返与 SSE 流式；需 Bearer 短期令牌 |
| `GET /api/celestrak/<group>` | 卫星 TLE；组名受白名单约束 |
| `GET /api/launches` | 火箭发射 |
| `GET /api/cyclones` | 活跃气旋 GE 数据 |
| `GET /api/fires/perimeters?west=&south=&east=&north=` | 火线周界 |
| `GET /api/route?kind=&from=&to=` | 导航路线 |
| `GET /api/gtfs/<feed>` | 公交 GTFS-RT |
| `GET /api/gbfs?system=` | 共享单车 GBFS |
| `POST /api/voice/token` | 请求头 `x-ge-key` 携带用户密钥，换取语音临时令牌 |
| `GET /api/firms` · `GET /api/firms/status` | 请求头 `x-ge-key` 携带用户 MAP_KEY，查询热点或配额状态 |
| `GET /api/amap/status` · `GET /api/amap/tools` | 高德 MCP 兼容通道状态与工具清单（仅 `serve.mjs` 本地兼容保留，静态部署与工作台不调用）；四态 `data_mode`（`realtime` / `cached` / `frozen-sample` / `unreachable`），`unreachable` 不带 `data` 字段 |
| `POST /api/amap/<工具名>` | 兼容通道：15 项白名单工具的服务端代理（白名单在 `supabase/functions/shared/amap-spec.mjs`）；`args` 非法返回 400 `invalid_params`，未登记工具名一律拒绝 |
| `GET /api/amap-gui/status` | 兼容通道：转发本机 `amap-gui` 容器状态；需同源页面注入的 `x-ge-amap-gui-token` |
| `POST /api/amap-gui/run` | 兼容通道：白名单子命令转发：`mapState`（仅 `action=get`）、`searchPOI`、`route`（仅 `type=driving`）、`getLastEvent`；其余子命令与取值一律 400 |
| `GET /_AMapService/*` · `GET /_AMapStyles` | 高德 JSAPI serviceHost 代理（统一入口使用）：前者只放行 `/v3|v4/<段>` 并追加 `jscode`，后者转发 `webapi.amap.com/v4/map/styles` |

气候路由的成功响应统一包含 `ok`、工具、城市或几何、评级状态、风险等级、证据、来源、时间、数据模式与免责声明。失败响应区分参数错误、源不可达、快照缺失、超时和熔断等语义。离线重放只替换数据源，不放宽校验与契约。

## 5. 演示离线包运行时

当前主交付是 `offline-preview/高德空间智能商业决策哨兵-演示离线版.html`，由 `work/build-offline.mjs` 生成：

1. 只装演示模式（`app/demo.html` 这一仅供离线构建的入口），不装工作台；工作台依赖 `/api/*`，不入包。
2. `file://` 双击可开，零 HTTP/HTTPS 外联；世界要素与 8 城数据内联。
3. 离线不加载在线高德地图，页面如实提示降级；地球、展签与判定仍可用。
4. 包内没有工作台，所以 `file://` 下不给「工作 / 演示」模式切换。
5. 断言由 `work/check-offline-demo.mjs` 执行（含体积、无外链、无 `assets/` 残留、0 pageerror、无模式切换）。

旧页离线预览 `offline-preview/…-离线预览.html` 与其构建器 `work/legacy/build-standalone.mjs` 已随旧页于 2026-12-09 删除，不再生成。

## 6. 依赖与本地运行时

本项目有一个 npm 开发依赖 `@amap-lbs/amap-gui@1.0.3`，用于本机 Electron 地图容器与 CLI 兼容通道；它不是当前浏览器运行时依赖，统一入口不加载该容器。第三方浏览器运行时仍放在 `vendor/`（旧页删除后已无消费者，仅作供应链基线），版本与 SHA-256 基线见 `vendor/vendor-lock.json` 和 `vendor/VENDORS.md`。

| 依赖 | 当前版本 | 本地路径 | 许可 | 归属 |
|---|---:|---|---|---|
| three.js | 0.185.0 | `vendor/three/0.185.0/` | MIT | 旧页归档 |
| Cesium | 1.124.0 | `vendor/cesium/1.124.0/Build/Cesium/` | Apache-2.0 | 旧页归档 |
| satellite.js | 6.0.2 | `vendor/satellite.js/6.0.2/` | MIT | 旧页归档 |
| pbf | 3.3.0 | `vendor/pbf/3.3.0/` | MIT | 旧页归档 |
| i18next | 27.2.7 | `vendor/i18next/27.2.7/` | MIT | 旧页归档 |

当前工作台的运行时依赖走 `app/package.json`（Vue 3 / Vite / Element Plus 等），不再从 `vendor/` 取。

```bash
npm install
npm run amap:cli
npm run amap:gui
```

高德 GUI 的容器与 `serve.mjs` 的 `/api/amap-gui/*` 转发属于 2026-12-05 旧页能力（旧页已删除），当前产品不加载、不作为承诺；`file://` 演示离线包也不含该配置块。命令与版本以 `npm ls @amap-lbs/amap-gui`、`npm run amap:cli` 的实际输出为准，仓库不再维护该工具的逐条实测笔记。

```bash
npm run check:vendor
node work/fetch-vendor.mjs --check
```

`src/locales/` 是旧页六语资源，旧页删除后已无消费者；当前统一入口的双语文案在 `app/src/i18n/`。

## 7. 数据目录与产物

| 路径 | 内容与用途 |
|---|---|
| `data/demo-source/geo.json` | 当前演示底图的唯一数据源（176 要素，边界已整改） |
| `data/demo-source/cities.json` | 当前 8 城展签数据源 |
| `data/demo-source/cities-en.json` | 8 城与展览文案的英文覆盖层 |
| `app/public/demo/world.geojson` | 由 `npm run demo:data` 生成的运行时资产 |
| `app/public/demo/cities.json` | 同上 |
| `data/samples/manifest.json` | 冻结样例清单与采集时间 |
| `data/samples/upstream/` | 按上游格式保存的冻结响应 |
| `data/samples/amap/` | 15 项高德 MCP 冻结样例（12 核心 + 3 唤端）与 `manifest.json` |
| `data/climate/sdg-indicators-v1.json` | 本地版本化 SDG 指标快照 |
| `offline-preview/高德空间智能商业决策哨兵-演示离线版.html` | 当前演示离线包生成产物 |
| `offline-preview/README.md` | 预览目录生成说明 |

样例保留原始采集日期，不代表当前观测。文件数量、JSON 大小和预览 HTML 大小易随构建变化，以对应检查或构建命令输出为准，不在文档中固定。

## 8. 验证与构建命令

`package.json` scripts 是当前权威：

```bash
npm run validate          # check-build + check-demo-data + check-docs + check-controls + check-view-machine（当前链路）
npm run check:build       # 统一入口产物门禁 + 归档能力禁用静态断言
npm run check:demo-data   # 数据源与生成物 0 漂移
npm run check:docs        # docs/文档索引.md 0 断链
npm run check:controls    # 设置面板控件形态 + earth.* 零读写
npm run check:view-machine # 组件层不得持有互斥第二真源
npm run check:offline:demo # 演示离线包（file://）
npm run check:vendor      # 依赖基线
npm run check:backend     # 后端回归
npm run check:climate     # 气候单元检查，不含联网集成
npm run check:llm         # LLM 单元检查，不调用真实密钥
npm run check:business    # 商业模型纯计算单测（历史口径，非当前判定）
npm run fetch:vendor      # 重新落地依赖，需要网络
npm run offline:build     # 生成演示离线包
npm run pack              # 正式打包 ZIP（先跑 --dry-run 复核清单）
npm run amap:cli          # amap-gui 帮助（兼容通道）
npm run amap:gui          # amap-gui Electron 容器（兼容通道）
```

补充检查：

```bash
node work/fetch-climate-data.mjs --check
node --test work/check-pack.mjs
```

`npm run validate` 中的文档路径检查主要覆盖 `AGENTS.md` 和检查器发现的本机命令文档，不遍历全部 Markdown。其他文档的路径与链接必须单独核对。浏览器功能仍需实际打开页面验证，静态检查不能替代。

### 8.1 性能基线

埋点已就位（`app/src/telemetry.ts`），但**基线数字尚未采集**。下表只登记指标、目标与测法；取得实跑数字前一律留「待采集」，**不得填推测值**——填错的基线会让后续所有验收失去参照。

| 指标 | 目标 | 埋点事件 / 测法 | 基线 |
|---|---|---|---|
| 首屏可交互（P75） | ≤3 s | `sentinel.perf.first-interactive`；30 次冷启动取 P75 | 待采集 |
| 单次选址任务步数 | ≤5 步（桌面） | `sentinel.task.steps`；10 个典型任务取中位数 | 待采集 |
| 模式切换误操作率 | <2% | `sentinel.mode.switch` 的 `unexpected`；20 人×10 次切换 | 待采集 |
| 报告生成耗时（P95） | ≤1.5 s | `sentinel.perf.report`；本地规则规划器，含 LLM 时单独记上游耗时 | 待采集 |
| 四态驻留时长 | 无目标值，仅观测 | `sentinel.data.mode.duration` | 待采集 |
| 静态包零外联 | 100% 通过 | 离线 `file://` 打开，DevTools Network 外联请求数 = 0 | 待采集 |

采集方式：`npm start` 后打开 `http://127.0.0.1:8787/workbench/?ge_debug`，在控制台读 `__GE_TELEMETRY__.events()`。埋点默认纯内存、sink 默认关闭且无 endpoint，不入库、不外发；`file:` 与 offline 态下 sink 被硬禁用。

口径说明：

- 首屏可交互量的是「顶栏与任务卡挂载完成」，不等地图 `complete`——地图是懒加载的，等它会把「可交互」量成「地图就绪」，两者相差一个异步 chunk 的时间。
- 任务步数用捕获期监听统一计数（只认用户真实交互，不认程序派发的合成事件），因此不会因手写 `+1` 漏算而系统性偏低。
- 四态时长取 `rest` 槽作代表，不是跨槽合成结论；各槽独立，不存在「最弱档」合成口径。
- 埋点**无法观测高德 JSAPI 内部创建的 WebGL context**（见 `telemetry.ts` 的 `recordLayerContext` 注释），因此不得据 `layerContext` 声称 GPU context 总数。

## 9. 部署边界

### 9.1 静态托管与同源网关

当前产品是**无后端应用**：`npm --prefix app run build` 生成的 `workbench/`（工作台 + `demo.html`）可直接托管到任意静态主机，`GE_STATIC=1` 时使用相对 base，可挂在任意子路径。工作台按需访问三类外部服务，全部由浏览器直连：

- `https://restapi.amap.com/v3`：地理编码/行政区、周边检索、步行与驾车路径、天气；
- `https://api.open-meteo.com`：高温与洪涝预报；
- 高德 JS API 2.0 与 LOCA 2.0：底图、3D 视图与图层（加载器与瓦片直连高德官方域名）。

高德 Key 由使用者在页面「设置 → 高德密钥」填入，只存本机 `localStorage`，因此**静态托管不需要任何服务端注入**。

`serve.mjs` 提供的同源接口按用途分三类：

- 当前产品仍会调用：`/api/license`（许可状态；静态托管下探测失败即按 `unverified` 处理，报告只出演示口径）。
- 兼容/可选：`/api/amap/*`（服务端代理通道，Key 只从环境变量读）、`/api/climate/*`、`/_AMapService/*`、`/api/report/pdf`；`/legacy` 归档页与旧预览可用，当前工作台与 `/demo` 不依赖。
- 旧页专用：`/api/weather`、`/api/rates`、`/api/llm/*`、卫星/发射/火线/路线等 GE 图层代理与语音令牌。

静态托管只会失去第二、三类接口：许可门禁退化为 `unverified`（只能出演示口径报告），地图与采集仍可用（前提是使用者自填 Key）。演示离线包则相反：只装 `/demo`，`file://` 零外联，不依赖上述任何接口。

### 9.2 Supabase Edge Function

当前没有 `supabase/config.toml`，也没有集中端点配置。平台默认使用 JWT 网关，而前端不会自动获得或携带 Supabase JWT，因此本地同源 `/api/*` 的访问方式不能直接套用到 Edge 地址。

可部署的现有函数为 `weather`、`rates`、`climate`、`llm`：

```bash
supabase functions deploy weather --project-ref <project-ref>
supabase functions deploy rates --project-ref <project-ref>
supabase functions deploy climate --project-ref <project-ref>
supabase functions deploy llm --project-ref <project-ref>
```

部署前必须明确并验证以下事项：

- 前端端点需要源码替换，或由同源网关完成路径映射。
- Edge 网关鉴权需要明确配置；前端不会自行签发 Supabase JWT。
- `ALLOWED_ORIGIN` 只控制 CORS 响应，不等于鉴权或网关放行。
- Edge 侧未捆绑 SDG 快照，`climate` 的 `sdg` 路由返回 `snapshot_missing`；其余八条气候路由可用。
- 部署单个函数不会同时部署静态站点、其他函数、数据库或 Secrets，也不等于整站上线。
- LLM 为可选函数；未配置 `LLM_API_KEY` 时 `exchange` 返回 demo 语义。Secrets 需在部署平台单独配置。

### 9.3 浏览器直连与离线

`--offline` / `GE_OFFLINE=1` 只保证服务端代理不访问上游；`?offline=1` 只影响本页 `/api/*`。USGS、nowCOAST、GIBS、风场、数据中心、大坝等浏览器直连图层仍可能外联。只有以 `file://` 打开的单 HTML 预览版保证零 HTTP/HTTPS 外联。

## 10. 项目文档与可选分发产物

当前项目文档与生成产物包括：

- [README.md](README.md)：项目唯一入口。
- [QUICKSTART.md](QUICKSTART.md)：五分钟操作指南。
- [ENVIRONMENT.md](ENVIRONMENT.md)：本文。
- [AGENTS.md](AGENTS.md)：工程架构与开发约定。
- [SECURITY.md](SECURITY.md)：安全与密钥边界。
- [DATA_SOURCES.md](DATA_SOURCES.md)：数据源与归因。
- [LICENSE-NOTES.md](LICENSE-NOTES.md)：许可与资产变更。
- [MAP-COMPLIANCE-NOTES.md](MAP-COMPLIANCE-NOTES.md)：底图地理数据说明。
- [app/README.md](app/README.md)：工作台实现、判定口径与真实数据边界。
- [docs/文档索引.md](docs/文档索引.md)：项目文档索引。
- `offline-preview/`：预览 HTML 及其生成说明。

需要预览可选分发 ZIP 时，只运行：

```bash
node work/pack.mjs --dry-run
```

文件清单和压缩大小以命令输出为准。正式 `npm run pack` 会生成 ZIP：环境文件（保留 `.env.example`）、`.git/`、`node_modules/` 与本地 Agent 状态目录（`.mimosa/`、`.qoder/`、`.zcode/`）已被排除规则跳过，但日志、PDF/PPTX 与 `work/ui-audit-*` 一类审计目录不在排除范围，执行前必须人工审查完整清单。打包器的必需文件、疑似密钥、体积和 CRC 检查不能替代人工复核；复核完成前不要执行正式打包。

## 旧页高德 JS API 2.0 三维商业视图（2026-12-01 · 归档）

> 本节原**只对已删除的 `legacy/index-2026-12-05.html` 生效**。当前统一入口的地图实现在 `app/src/map/`（`map.ts`、`loader.ts`、`config.ts`、`loca-evidence.ts`），Key 由页面自填、不经服务端注入，下表所有「服务端注入 / `earth.amap_*` 开关 / `/_AMapService` 强制」口径均不适用于当前产品。

| 项 | 取值 / 说明 |
|---|---|
| 触发条件 | HTTP 主版本 + `.env` 内 `AMAP_JSAPI_KEY`、`AMAP_SECURITY_JS_CODE` 均非空 + 开关 `earth.amap_jsapi_3d` 开启 |
| 服务端路由 | `/_AMapService/*` → `https://restapi.amap.com/*`（白名单 `/v3|v4/<段>`，服务端追加 `jscode`）；`/_AMapStyles` → `https://webapi.amap.com/v4/map/styles` |
| 注入方式 | 仅旧页（`/legacy` 响应）注入 `<script id="ge-amap-jsapi-config">`，`Cache-Control: no-store`；盘上文件、预览产物与 ZIP 均不含该块 |
| 状态位 | `GET /api/health` → `jsapi: { configured, security_code_configured, enabled, mode, service_host, style_proxy, security_code:'server-only' }` |
| 端口 | `serviceHost` 随 `PORT` 变化（默认 `http://127.0.0.1:8787/_AMapService`） |
| 离线 | `--offline` / `GE_OFFLINE=1` → 配置块 `enabled=false`，不加载在线底图；`?offline=1` 由前端会话级禁用 |
| 预览版 | `file://` 单文件预览版不注入配置、不内联加载器，两枚开关置灰禁用，零 HTTP/HTTPS 外联 |
| 外部域名 | JSAPI 加载器与地图瓦片直连高德官方域名（属在线使用，不 vendor）；实际域名以浏览器 Network 面板实测为准，本文不预先列清单 |
| 界面接管 | `[data-amap3d="on"]` 时隐藏主舞台 HUD（`.stage-hud`）与城市展签面板（`.panel`）：后者 `z-index:10` 高于 3D 舞台 `z-index:5`，不让位会整条压住右侧图层面板 |
| GLCustomLayer | `earth.amap_glcustom` 默认关；因设置面板在 3D 内让位，该开关需在进入 3D 前预设，进入时由 `amap3dEnable()` 的还原分支应用；失败只提示、不阻断底图 |
| 热力图插件 | `AMap.HeatMap` 在 `AMapLoader.load` 的 `plugins` 中声明，并在建图后等 `AMap.plugin` 回调；本版 `AMap.Heatmap` 为同名空壳桩，构造用 `new AMap.HeatMap(map, opts)`（详见 addendum 第五节） |
| 建图前置 | 容器须非零尺寸（`amap3dWaitSize()` 最多等 2s），`AMap.Map` 传 `resizeEnable:true`；否则 boot 恢复时报 `Invalid Object: Pixel/LngLat(NaN, NaN)` |
| 生产部署 | `127.0.0.1` 写法只适用本地开发；对外部署须 HTTPS 反向代理同构转发，密钥仍只留在服务端 |
