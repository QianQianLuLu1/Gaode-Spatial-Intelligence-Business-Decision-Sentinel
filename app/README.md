# 选址工作台（MVP 第一垂直切片）

Vue 3 + Vite 的工作台，是当前主入口（`/` → `/workbench/`）；演示入口 `/demo` 与它共用 `src/domain/site` 判定。覆盖长沙咖啡/茶饮、两类路由、1–3 候选、硬门槛判定、证据链、高德 3D 地图与一页报告。

## 运行

**无后端架构**：不依赖任何服务器、数据库或云函数，可纯静态部署。高德数据经浏览器直调 Web 服务 REST API（restapi.amap.com），气候数据直连 Open-Meteo；三类高德 Key 由使用者在页面「设置」中自行填入，只存本机 localStorage。

前置：Node 22+。Key 在页面顶栏「设置 → 高德密钥」填入（仅存本机浏览器）：

- `JSAPI Key`（Web 端，地图渲染）
- `JSAPI 安全密钥`（2021-12-02 后申请的 Key 必配；无后端下经 `securityJsCode` 前端配置）
- `Web 服务 Key`（REST 采集：地理编码、周边检索、步行路径）

```powershell
# 本地开发
npm --prefix app run dev          # Vite 开发服务器（5173）

# 静态构建 + 任意静态托管（GitHub Pages / Vercel / 本地静态服务）
$env:GE_STATIC='1'; npm --prefix app run build   # 产物 workbench/，相对 base，可挂任意子路径

# 或用仓库自带 serve.mjs 托管（保留 /api 代理兼容，非必需）
npm --prefix app run build
node serve.mjs                    # http://127.0.0.1:8787/workbench/
```

页面使用 hash 路由：`#/`（任务列表，`#/tasks` 仅旧书签跳转）、`#/workbench/:id`、`#/report/:id`。顶栏「实时采集 / 演示数据」切换数据模式。

## 常用命令

| 命令 | 作用 |
| --- | --- |
| `npm --prefix app run dev` | Vite 开发服务器（5173，代理 `/api` 到 8787） |
| `npm --prefix app run typecheck` | vue-tsc 类型检查 |
| `npm --prefix app run test -- --run` | 131 项单元/组件/流程测试 |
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
src/__tests__/       131 项测试
```

## 判定口径

- 员工店 7 步，商场店 8 步；硬门槛：锚点、商圈、商场母体、楼层/入口、竞争、可达、气候。
- `fail → drop`，`unknown → supplement`，成本缺失 → `supplement`，成本低分 → `supplement`，其余 `go`。
- 批次五出口：全 go、可组合、部分 go、逐点处理、全 drop；不做「整批捆绑」。
- 报告固定 6 段，版本 `mwp-0.1`；演示数据加水印「不得用于付费交付」。

## 真实数据边界

- 单点预算 10 次调用：街边店 8 次（地理编码、地铁 around、枢纽地理编码、商场 around、同类 around、步行、高温、洪涝）；商场店父级商场走地理编码，同为 8 次；未填商场名时 around + 地理编码为 9 次，仍在 10 次上限内。
- Element Plus 组件与样式按需引入（`unplugin-vue-components` + `ElementPlusResolver`），不再加载全量 `dist/index.css`；`ElMessage` 单独引入样式，中文 locale 由 `el-config-provider` 提供。
- 高德 `place/around` 单页最多 20 条：命中 20 时标注「≥20（高德单页返回上限）」，不把截断值当精确值。
- 任一步失败转 `unknown` 并在「采集说明/证据抽屉」列缺口，不写 0、不写空数组。
- REST 直调成功一律 `realtime`：无服务端缓存层，不存在 `cached` 态；失败按 `unreachable` 如实标注。
- 三类 Key 只存本机 localStorage（`sentinel.amap-keys.v1`），不进源码、不进构建产物；Web 服务 Key 随请求暴露给浏览器属无后端方案的固有代价，请配额白名单 + 演示后重置。
- 地图依赖 WebGL；无 WebGL、Key 未填或安全密钥缺失时降级为坐标列表，不阻塞判定。
- 报告 PDF 由浏览器端 html2pdf.js 生成（动态加载，仅导出时取用）；许可未验时报告强制演示水印，导出件不可冒充交付件。

## 安全提醒

演示结束后请在高德控制台重置 Web 服务 Key 与安全密钥，并按实际域名/Referer 收紧 JS API Key 白名单。Key 只存本机浏览器，不入库、不进日志、不写进报告。

## 验收记录

- 判定口径：竞争阈值集中在 `constants.ts` 的 `COMPETITION`，商圈/可达半径同样常量化；改动后必须重跑 `node work/calibrate-thresholds.mjs`。
- 图例：地图左下常驻，逐项显示来源 / 时间 / 数据模式；无几何、代理圆、坐标非法、渲染异常各有原因码，缺口不隐藏。
- 单测：33 文件 / 131 项通过（含域层判定、演示跨视图一致性、内联离线数据）。
- 页面门禁：22/22（健康、`/workbench/`、`/demo`、资源、JSAPI 注入、许可状态、密钥不回传、主站不回归）。
- 报告导出：`POST /api/report/pdf` 只收报告模型，固定模板 + CSP；许可未验时强制水印、商用导出 403。
- 真实数据：3/3 候选出现「实时」证据；A 8 次、B 6 次、C 8 次调用；洪涝证据逐点出现并标注未分级；地图 3D 已加载；报告 6/6 段。
- 商场代理路径：不填父级商场时真实采集 9 次，父级商场转「有条件」，8 步无待补证。
- W4 验收：12 条 11 通过 / 1 部分通过（"采集中"瞬态）；UI 脚本 `work/check-w4-ui.mjs` 19/19；三点实采 `work/check-w4-samples.mjs` 20 次调用 0 失败（0 可谈 / 1 补证 / 2 放弃），复跑两条命令即可复核。
- 既有回归：`validate`、`check:offline`（154 断言）、`check:business`（10）、`check:backend`（23）、`check:climate`（31）全绿。
