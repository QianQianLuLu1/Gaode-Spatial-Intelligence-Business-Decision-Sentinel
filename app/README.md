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

页面使用 hash 路由：`#/`（任务列表，`#/tasks` 仅旧书签跳转）、`#/workbench/:id`、`#/report/:id`。顶栏「实时采集 / 演示数据」切换数据模式，「工作 / 演示」分段控件切换模式（切换只改 URL 的 `mode` 参数，刷新后停留在当前模式；两种模式用 `KeepAlive` 缓存，已选点位与分镜进度不丢）。`app/demo.html` 只供 `GE_OFFLINE=1` 的单文件离线包构建，不注册路由、不进导航。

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
- 报告 PDF 由浏览器端 html2pdf.js 生成（动态加载，仅导出时取用）；许可未验时报告强制演示水印，导出件不可冒充交付件。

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
