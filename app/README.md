# 选址工作台（MVP 第一垂直切片）

Vue 3 + Vite 的工作台，是当前唯一入口（`/` → `/workbench/`）。演示模式是同一入口的 `?mode=demo`，与工作台共用 `src/domain/site` 判定，顶栏分段控件可在两种模式间切换。覆盖长沙咖啡/茶饮、两类路由、1–3 候选、硬门槛判定、证据链、高德 3D 地图与一页报告。

## 运行

**无后端架构**：不依赖任何服务器、数据库或云函数，可纯静态部署。高德数据经浏览器直调 Web 服务 REST API（restapi.amap.com），气候数据直连 Open-Meteo；三类高德 Key 由使用者在页面「设置」中自行填入，只存本机 localStorage。**正式部署与多人使用推荐服务端代理通道**（`node serve.mjs` 注入 `__GE_AMAP_JSAPI__`）：Key 不进浏览器，设置页显示 `PROXY_SAFE`；纯静态通道显示 `KEY_EXPOSED`，属该通道的固有代价。

前置：Node 22+。Key 在页面顶栏「设置 → 高德密钥」填入（仅存本机浏览器）：

- `JSAPI Key`（Web 端，地图渲染）
- `JSAPI 安全密钥`（2021-12-02 后申请的 Key 必配；无后端下经 `securityJsCode` 前端配置）
- `Web 服务 Key`（REST 采集：地理编码/逆地理、行政区、周边/关键字/多边形检索、POI 详情、输入提示、步行与驾车路径、距离矩阵、天气）

```powershell
# 本地开发
npm --prefix app run dev          # Vite 开发服务器（5173）

# 静态构建 + 任意静态托管（GitHub Pages / Vercel / 本地静态服务）
$env:GE_STATIC='1'; npm --prefix app run build   # 产物 workbench/，相对 base，可挂任意子路径

# 或用仓库自带 serve.mjs 托管（保留 /api 代理兼容，非必需）
npm --prefix app run build
node serve.mjs                    # http://127.0.0.1:8787/workbench/
```

页面使用 hash 路由：`#/`（任务列表，`#/tasks` 仅旧书签跳转）、`#/workbench/:id`、`#/report/:id`。顶栏恒定只有品牌、返回、「工作 / 演示」分段控件与设置四项（`components/TopBar.vue`，两种模式共用同一套实现，形态不随模式、相机态、数据源或视口变化）；「实时采集 / 演示数据」与能力健康灯在页面内容区（`components/WorkControls.vue`）。模式切换只改 URL 的 `mode` 参数，刷新后停留在当前模式；两种模式用 `KeepAlive` 缓存，已选点位与分镜进度不丢。`app/demo.html` 只供 `GE_OFFLINE=1` 的单文件离线包构建，不注册路由、不进导航。

## 常用命令

| 命令 | 作用 |
| --- | --- |
| `npm --prefix app run dev` | Vite 开发服务器（5173，代理 `/api` 到 8787） |
| `npm --prefix app run typecheck` | vue-tsc 类型检查 |
| `npm --prefix app run test -- --run` | 全量单元、组件与流程测试（文件与条数以输出为准） |
| `npm --prefix app run build` | 构建到根目录 `workbench/` |
| `node work/check-workbench.mjs` | 页面、资源、JSAPI 注入、许可状态、密钥不回传门禁 |
| `npm run check:pdf` / `npm run check:pdf:live` | 报告模板单测 / 真浏览器 PDF 端到端 |
| `node work/check-workbench-live.mjs` | Edge 无头浏览器 + 真实高德/气候采集验收 |

根 `package.json` 也提供 `workbench:dev`、`workbench:build`、`workbench:test`、`check:workbench`。

## 目录

```
src/domain/site/     纯函数域层：路由、成本、证据、判定、批次、报告、演示数据
src/services/        高德 REST 直调（amap.ts，12 个工具）、气候直连（climate.ts）、许可（license.ts）、POI 事实归一化、本地存储
src/stores/task.ts   Pinia 状态：任务/候选/成本/采集/批次，含候选提升
src/map/             AMap JS API 2.0 加载、建图、覆盖物、LOCA 图层、能力五槽、合规常驻归因
src/components/      表单、步骤轨、结论卡、证据抽屉、预算条、地图、能力灯、POI 检索
src/views/           任务列表、工作台、报告
src/__tests__/       单元、组件与流程测试（数量以命令输出为准）
```

## 判定口径

- 员工店 7 步，商场店 8 步；硬门槛：锚点、商圈、商场母体、楼层/入口、竞争、可达、气候。
- `fail → drop`，`unknown → supplement`，成本缺失 → `supplement`，成本低分 → `supplement`，其余 `go`。
- 批次五出口：全 go、可组合、部分 go、逐点处理、全 drop；不做「整批捆绑」。
- 报告固定 6 段，版本 `mwp-0.2`（每段带数据模式/时间/证据 chip，缺口逐条列补证）；演示数据加水印「不得用于付费交付」。

## 真实数据边界

- 单点预算 18 次调用（`SITE_BUDGET`）：街边店 12 次（地理编码、枢纽 around、枢纽地理编码、行政区边界、商场密度、同类 around、步行、医院 around、驾车、高温、天气、洪涝），竞争改分页累加后最多多翻 4 页；另加 1 次 `maps_distance`（直线距离，标 proxy）与 1 次 `maps_regeocode`（AOI 名称，附加证据），仍以 18 次为硬上限；商场店父级商场走地理编码；未填商场名时 around + 地理编码再加 1 次。
- Element Plus 组件与样式按需引入（`unplugin-vue-components` + `ElementPlusResolver`），不再加载全量 `dist/index.css`；`ElMessage` 单独引入样式，中文 locale 由 `el-config-provider` 提供。
- 高德 `place/around` 单页最多 20–25 条：竞争计数按 `page_num/page_size` 分页累加、按 uid 去重；翻到短页即穷尽给精确值，取满 5 页仍有余量时标「≥N（未穷尽）」并降置信（`truncated`），不把下界写成精确家数。
- 任一步失败转 `unknown` 并在「采集说明/证据抽屉」列缺口，不写 0、不写空数组。
- REST 直调成功一律 `realtime`：无服务端缓存层，不存在 `cached` 态；失败按 `unreachable` 如实标注。
- 三类 Key 只存本机 localStorage（`sentinel.amap-keys.v1`），不进源码、不进构建产物；静态通道下 Web 服务 Key 随请求暴露给浏览器（`KEY_EXPOSED`），代理通道由服务端持 Key（`PROXY_SAFE`）；无论哪种都请配额白名单 + 演示后重置。
- 地图依赖 WebGL；无 WebGL、Key 未填或安全密钥缺失时降级为坐标列表，不阻塞判定。
- 报告 PDF 由浏览器端 html2pdf.js 生成（动态加载，仅导出时取用）；**含冻结样例或许可未验时导出禁用**（按钮 `disabled` + `aria-disabled` + `tabindex="-1"`，且 `exportPdf()` 入口二次拦截），不靠水印兜底——导出件的水印可能被裁掉而文件继续流通。

## 状态与数据态说明

- **四态来源**：界面上的数据态派生自 `domain/site/evidence.ts` 的 `dominantMode()`（任务级，最弱档优先）与 `map/capabilities.ts` 五槽（能力级）。**不读 `viewMachine.dataMode`**——该字段在生产代码中从未被写入，默认值恒为 `unreachable`，渲染它等于把「不可达」当成状态显示。四态到 UI 的完整映射见 `DATA_SOURCES.md` §9.1。
- **预览版经 HTTP 连主版本时，LLM 行为由主版本及其密钥决定**，UI **不得**标注「本地规划器」；只有确实降级到本地规则规划器时才可如此标注。静态托管无主版本健康接口时自动使用内联样例，横幅文案必须是「未连接主版本健康接口，已使用内置样例」，不得伪装成实时。
- **不得统一显示「AI 分析中」**：主版本无 LLM 密钥或上游失败时明确降级本地规则规划器，这些分支必须在界面上如实区分。
- **埋点口径**：`app/src/telemetry.ts` 默认纯内存、sink 默认关闭且无 endpoint，不入库、不外发；`file:` 与 offline 态硬禁发。**无法观测高德 JSAPI 内部创建的 WebGL context**——`layerContext` 只统计本项目自建句柄，因此不得据它声称 GPU context 总数。
- **自检会暴露 Key**：设置页「自检」真实请求高德一次，暴露面与正常采集相同（纯前端固有代价，见 `SECURITY.md` 第七节）；它只复用已加载的 `window.AMap`，不主动加载 SDK。

## 视图状态机与跳转契约表

状态机是 `app/src/composables/viewMachine.ts` 的纯 `reduce()`：`{ route, camera, panel, dialog, cameraPreset, selectedCandidate, expandedEvidence, runtime, dataMode }`。**所有跳转必须经它派发动作**，组件层不得自持互斥第二真源（`work/check-view-machine.mjs` 的 R1/R1b/R2/R3 会拦截）。

两个正交维度不要混淆：`camera` 是 `2d | 3d | god` 的互斥态（决定谁让位，**不影响顶栏**——顶栏形态恒定）；`cameraPreset` 是 `city | street | overview | demo` 的镜头数值档位（见 `map/cameraPresets.ts`，pitch 恒在官方 0–83 内）。

`runtime` / `dataMode` **只能经 `dispatchData()` 写入**，`dispatch()` 的运行时白名单会拒绝它们。

### 跳转契约

| 来源 | 动作 | 目标 | 保留 | 重置 | 返回行为 |
|---|---|---|---|---|---|
| 工作台 | 顶栏点「演示」 | `?mode=demo` | `dataMode`、任务快照、候选 | 镜头→demo 预设、关 dialog、收 panel | 顶栏点回工作台，保留任务 |
| 演示 | 顶栏点「工作」 | `/` | `dataMode`、任务快照 | 镜头→workbench 预设、关 dialog、收 panel | 同上 |
| 任意 | 浏览器后退 / Esc | 同路由 | 全部 | 仅退最上层（dialog → 返回栈 → panel） | **不跨模式**；跨模式必须显式点顶栏 |
| 候选卡 | 点「看证据」 | 证据抽屉展开 | 地图镜头 | `panel=candidates` | Esc/关闭回 `panel=none` |
| 证据条目 | 点条目 | 展开 POI 事实块 | 一切 | `expandedEvidence` | 入栈 `evidence-node`，Esc 还原 |
| 报告段 | 点证据 chip | 回到工作台同一证据 | 报告滚动位置 | 关报告面板 + 定位证据 | 再点「报告」可回到报告 |
| 顶栏 | 点设置 | `dialog=settings` | 地图（`pauseMap()` 停 LOCA 动画） | 无 | Esc/× 关闭并 `resumeMap()` + `resize()` |
| 未配 Key | 点「改用演示数据」 | `dataSourceMode=demo` | 镜头 | 数据换样例并挂采集时间横幅 | 内容区可切回实时采集 |
| 进入任务 | `enterTask(id)` | 该任务 | `route` / `camera` / `runtime` / `dataMode` / `cameraPreset` | `panel`、`dialog`、选中候选、展开证据、**清栈** | 跨任务返回由 vue-router 承担 |

模式切换是**一次性提交**：`route/enter` 在 reducer 内同时关掉所有 dialog、收起 panel、重置镜头到该模式默认预设。不这样做会出现「路由已变但弹窗还开着」的竞态——用户在演示页看到工作台的设置框。

### 地图生命周期

`app/src/map/runtime.ts` 是 `AMap.Map` 的唯一持有者：

- `acquireMap()` 首次建图并持有，后续调用复用同一句柄（引用计数 +1）；并发 acquire 共用同一次建图。
- 模式切换只调 `setCamera(preset)` / `setLayers()`，**不销毁实例**。
- `dialog` 打开 → `pauseMap()`（停 LOCA 动画与轮询，地图保持最后帧不黑屏）；关闭 → `resumeMap()` + `resize()`，镜头不变。
- 引用计数归零才 `destroy()`，销毁前把 canvas 宽高置 0 释放 renderingContext。

**口径限制**：只保证本项目创建的 `AMap.Map` 实例数恒为 1，**无法观测高德 JSAPI 内部的 WebGL context**，因此不得声称 GPU context 总数不增长。验收用 `?ge_debug` 读 `__GE.mapInstances()` 与 `__GE_TELEMETRY__.layerContext()`。

## 安全提醒

演示结束后请在高德控制台重置 Web 服务 Key 与安全密钥，并按实际域名/Referer 收紧 JS API Key 白名单。Key 只存本机浏览器，不入库、不进日志、不写进报告。

## 验收口径与命令

本目录不再记录某次验收的具体通过条数与调用次数（属过程记录，按 `AGENTS.md` 不入库）。复核一律以命令输出为准：

- 判定口径：竞争阈值集中在 `constants.ts` 的 `COMPETITION`，商圈/可达半径同样常量化；改动后必须重跑 `node work/calibrate-thresholds.mjs`。
- 图例：地图左下常驻，逐项显示来源 / 时间 / 数据模式；无几何、代理圆、坐标非法、渲染异常各有原因码，缺口不隐藏。
- 单测：`npm --prefix app run test -- --run`（文件与条数以输出为准）。
- 页面门禁：`node work/check-workbench.mjs`，覆盖健康检查、`/workbench/`、`?mode=demo`、旧书签重定向、资源完整性、JSAPI 注入、许可状态、密钥不回传与主站回归；项数以脚本输出为准。
- 演示门禁：`node work/check-demo.mjs`，在真浏览器里验 `/workbench/?mode=demo` 的地球渲染、候选卡与模式切换。
- 报告导出：浏览器端 `html2pdf.js` 动态 import 生成，固定模板 + 许可门禁（许可未验强制演示水印，商用导出禁用）；`POST /api/report/pdf` 是本地服务的可选通道，前端已不调用。
- 真实数据：`node work/check-workbench-live.mjs`（需先 `npm start` 并自备 Key），逐项校验四态标注与缺口，不预设通过条数。
