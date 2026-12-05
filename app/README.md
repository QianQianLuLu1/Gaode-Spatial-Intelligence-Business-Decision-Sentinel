# 选址工作台（MVP 第一垂直切片）

Vue 3 + Vite 的增量岛屿：独立挂在主站 `/workbench/`，不改动单文件 `index.html`。覆盖长沙咖啡/茶饮、两类路由、1–3 候选、硬门槛判定、证据链、高德 3D 地图与一页报告。

## 运行

前置：Node 22+，项目根 `.env` 已配置：

- `AMAP_MCP_WEB_SERVICE_KEY`（Web 服务，服务端调用 MCP）
- `AMAP_JSAPI_KEY`（Web 端 JS API 2.0）
- `AMAP_SECURITY_JS_CODE`（安全密钥，只在服务端注入 `serviceHost`）

```powershell
# 构建工作台
npm --prefix app run build

# 启动主站（默认 8787；端口被占用时换端口）
node serve.mjs
# $env:PORT=8788; node serve.mjs

# 打开
http://127.0.0.1:8787/workbench/
```

页面使用 hash 路由：`#/tasks`、`#/workbench/:id`、`#/report/:id`。顶栏「实时采集 / 演示数据」切换数据模式。

## 常用命令

| 命令 | 作用 |
| --- | --- |
| `npm --prefix app run dev` | Vite 开发服务器（5173，代理 `/api` 到 8787） |
| `npm --prefix app run typecheck` | vue-tsc 类型检查 |
| `npm --prefix app run test -- --run` | 89 项单元/组件/流程测试 |
| `npm --prefix app run build` | 构建到根目录 `workbench/` |
| `node work/check-workbench.mjs` | 页面、资源、JSAPI 注入、许可状态、密钥不回传门禁 |
| `npm run check:pdf` / `npm run check:pdf:live` | 报告模板单测 / 真浏览器 PDF 端到端 |
| `node work/check-workbench-live.mjs` | Edge 无头浏览器 + 真实高德/气候采集验收 |

根 `package.json` 也提供 `workbench:dev`、`workbench:build`、`workbench:test`、`check:workbench`。

## 目录

```
src/domain/site/     纯函数域层：路由、成本、证据、判定、批次、报告、演示数据
src/services/        HTTP、高德 MCP 代理、气候、单点 live 编排、localStorage
src/stores/task.ts   Pinia 状态：任务/候选/成本/采集/批次
src/map/             AMap JS API 2.0 加载、建图、覆盖物、图例模型
src/components/      表单、步骤轨、结论卡、证据抽屉、预算条、地图
src/views/           任务列表、工作台、报告
src/__tests__/       89 项测试
```

## 判定口径

- 员工店 7 步，商场店 8 步；硬门槛：锚点、商圈、商场母体、楼层/入口、竞争、可达、气候。
- `fail → drop`，`unknown → supplement`，成本缺失 → `supplement`，成本低分 → `supplement`，其余 `go`。
- 批次五出口：全 go、可组合、部分 go、逐点处理、全 drop；不做「整批捆绑」。
- 报告固定 6 段，版本 `mwp-0.1`；演示数据加水印「不得用于付费交付」。

## 真实数据边界

- 单点预算 10 次调用：街边店 8 次（地理编码、地铁 around、枢纽地理编码、商场 around、同类 around、步行、高温、洪涝）；商场店父级商场走地理编码，同为 8 次；未填商场名时 around + 地理编码为 9 次，仍在 10 次上限内。
- Element Plus 组件与样式按需引入（`unplugin-vue-components` + `ElementPlusResolver`），不再加载全量 `dist/index.css`；`ElMessage` 单独引入样式，中文 locale 由 `el-config-provider` 提供。
- 高德 `maps_around_search` 单页最多 20 条：命中 20 时标注「≥20（高德单页返回上限）」，不把截断值当精确值。
- 任一步失败转 `unknown` 并在「采集说明/证据抽屉」列缺口，不写 0、不写空数组。
- 自建令牌桶 24 突发 / 每分钟补 60，只防本机连点，不代表高德官方配额；上游 429 会以显式错误返回。
- JS API Key 会出现在页面运行期配置中（Web 端密钥本是公开标识）；安全密钥只经 `serviceHost`，不落页面。
- 地图依赖 WebGL；无 WebGL 或 Key 白名单未放行时降级为坐标列表，不阻塞判定。

## 安全提醒

演示结束后请在控制台重置 `AMAP_SECURITY_JS_CODE`，并按实际域名/Referer 收紧 JS API Key 与 Web 服务 Key 的白名单。`.env` 不入库、不进日志、不写进报告。

## 验收记录

- 判定口径：竞争阈值集中在 `constants.ts` 的 `COMPETITION`，商圈/可达半径同样常量化；改动后必须重跑 `node work/calibrate-thresholds.mjs`。
- 图例：地图左下常驻，逐项显示来源 / 时间 / 数据模式；无几何、代理圆、坐标非法、渲染异常各有原因码，缺口不隐藏。
- 单测：20 文件 / 89 项通过（W1 商场路由、未纳输入、六态；W2a 洪涝口径、EP 按需；W2b 口径常量、阈值回测、覆盖物与图例；W3 许可降级、报告模板；W4 网络降级文案）。
- 页面门禁：16/16（健康、`/workbench/`、资源、JSAPI 注入、许可状态、密钥不回传、主站不回归）。
- 报告导出：`POST /api/report/pdf` 只收报告模型，固定模板 + CSP；许可未验时强制水印、商用导出 403。
- 真实数据：3/3 候选出现「实时」证据；A 8 次、B 6 次、C 8 次调用；洪涝证据逐点出现并标注未分级；地图 3D 已加载；报告 6/6 段。
- 商场代理路径：不填父级商场时真实采集 9 次，父级商场转「有条件」，8 步无待补证。
- W4 验收：12 条 11 通过 / 1 部分通过（"采集中"瞬态）；UI 脚本 `work/check-w4-ui.mjs` 19/19；三点实采 `work/check-w4-samples.mjs` 20 次调用 0 失败（0 可谈 / 1 补证 / 2 放弃），见 `docs/验收/选址工作台W4验收-2026-12-06.md`。
- 既有回归：`validate`、`check:offline`（154 断言）、`check:business`（10）、`check:backend`（23）、`check:climate`（31）全绿。
