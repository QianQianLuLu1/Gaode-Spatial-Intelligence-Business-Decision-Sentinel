# AGENTS.md — 高德空间智能商业决策哨兵

本文件是当前工程的权威说明。描述以现有源码和可执行检查为准；不保留历史轮次记录，也不以旧报告代替本次验证。

## 项目概述

统一入口，两种模式：`/` 302 到 `/workbench/`（Vue 3 + Vite），默认选址工作台；演示模式是**同一入口**的 `?mode=demo`（三维地球 + 长沙三选一 + 展签），在顶栏分段控件里切换。两种模式用 `KeepAlive` 缓存，切回时已选点位、分析参数与分镜进度都还在。工作台与演示共用 `app` 的 `domain/site` 判定，演示任务用 `asOf` 冻结时钟，跨模式结论由 `demo-parity.spec` 硬校验。`serve.mjs` 提供静态托管、`/api/*` 代理与页面配置注入。

- 当前前端：`app/`（Vue 3、Vite 8、Pinia、Element Plus 按需）；构建产物在 `workbench/`，**单入口** `workbench/index.html`（演示模式是其中的懒加载 chunk）。
- 旧书签：`/demo`、`/demo/`、`/workbench/demo.html` 一律 301 到 `/workbench/?mode=demo`；`/index.html` 301 到 `/workbench/`。
- 单文件离线包：`work/build-offline.mjs` 用仅供离线构建的 `app/demo.html` 入口只装演示模式，产物 `offline-preview/高德空间智能商业决策哨兵-演示离线版.html`，`file://` 零外联；该入口不注册路由、不进导航。
- 旧页（2026-12-05 单页）及其 `work/legacy/` 脚本、`/legacy` 路由与 `legacy:*` 命令已于 2026-12-09 删除；需要时用 `git log` 取回。当前运行时依赖以 `app/package.json` 为准。
- 服务器只监听 `127.0.0.1`，默认 8787。

## 当前架构

> 旧页（`legacy/index-2026-12-05.html`）已于 2026-12-09 删除，本节原有的「渲染与预览 / 日地视角 / 设置与持久化 / GE 与 MA / 数据模式」小节随之移除；当前入口的能力与命令见 `README.md` 与 `app/README.md`。下方「高德通道」与「启动、API 与 Edge 命令」仍适用于当前服务端。

### 高德通道（`/api/amap/*`）

> **2026-12-06 起当前前端已改为无后端直调**：`app/src/services/amap.ts` 浏览器直调 `restapi.amap.com/v3`（geocode/geo、place/around、direction/walking），工具名沿用 MCP 口径并在前端归一化响应；Web 服务 Key 由设置页存 localStorage（`sentinel.amap-keys.v1`）。以下 `/api/amap/*` 描述保留为 `serve.mjs` 兼容通道的口径，静态部署不依赖它。

- **两套口径并存，不得混写**：气候契约是 `data_mode = live | sample | snapshot`（见 `supabase/functions/climate/core.mjs`）；高德通道单独使用四态 `realtime | cached | frozen-sample | unreachable`，只出现在 `/api/amap/*` 响应头 `x-amap-data-mode` 与 body 的 `data_mode`，以及 `/api/health` 的 `amap.mode`。
- `realtime` = 本次上游调用成功；`cached` = TTL 内或 stale 窗口内回退旧值；`frozen-sample` = 离线/预览模式重放 `data/samples/amap/` 中「工具名 + 规范化参数」精确匹配的样例；`unreachable` = Key 缺失、端点被拒、超时、网络失败且无缓存、样例缺失、限流。
- `unreachable` 响应**没有** `data` 字段，也不会给出 0 分或“无风险”结论；调用方必须按失败处理，不得用 `?? 0` 兜底。
- 工具白名单是 15 个 exact 名（`shared/amap-spec.mjs`），**不许**改回 `maps_schema_*` 之类通配；参数校验在服务端做，`args` 非法直接 `400 invalid_params`。
- Key 只在服务端：回退链 `AMAP_MCP_WEB_SERVICE_KEY` → `AMAP_WEBSERVICE_KEY` → `AMAP_KEY`；端点默认 `https://mcp.amap.com/mcp`，可用 `AMAP_MCP_URL` 覆盖（仅 https 公网）。Key 必须是**Web 服务**平台 Key；JS API Key 会 `USERKEY_PLAT_NOMATCH`。
- 自建令牌桶（容量 6、补充 12/min）与 TTL 缓存是**本项目**防护，不是高德官方配额。

## 启动、API 与 Edge 命令

以下命令均在项目根目录执行。

```bash
# 主版本
node serve.mjs
# http://localhost:8787
# Windows: start.bat；macOS/Linux: start.sh

# 服务端离线演示
node serve.mjs --offline
curl http://localhost:8787/api/health

# 天气与汇率
curl 'http://localhost:8787/api/weather?city=beijing'
curl 'http://localhost:8787/api/weather?lat=39.9&lon=116.4'
curl http://localhost:8787/api/rates

# GE 代理
# /api/celestrak/:group  group: stations/visual/gps-ops/glo-ops/galileo/geo/starlink
# /api/launches  /api/cyclones
# /api/firms?west=&south=&east=&north=&day=1  /api/firms/status
# /api/voice/token（POST，x-ge-key）
# /api/fires/perimeters?west=&south=&east=&north=
# /api/route?kind=car|bike|foot&from=lon,lat&to=lon,lat
# /api/gtfs/:feed  /api/gbfs?system=

# 九条气候路由
# /api/climate/heat?city=beijing
# /api/climate/air?lat=39.9&lon=116.4
# /api/climate/flood?city=beijing
# /api/climate/cyclones?city=tokyo
# /api/climate/earthquakes?city=tokyo&radius=300&days=7
# /api/climate/wildfire?city=newyork
# /api/climate/disasters?city=beijing
# /api/climate/sdg?country=CHN
# /api/climate/status

# LLM 代理
# POST /api/llm/exchange  长期密钥换 30 分钟 HMAC 短期令牌；无密钥返回 demo 语义
# POST /api/llm/chat      Bearer 短期令牌、tools 往返、SSE 流式
```

### Supabase Edge Function 部署

当前没有 Supabase 本地配置文件，也没有集中端点配置。部署使用平台默认 JWT 网关；前端不会自动携带 Supabase JWT，不能把本地同源 API 的访问方式直接当作 Edge 访问方式。端点替换必须修改源码并验证，不存在通过本地配置统一替换端点的前提。

```bash
supabase functions deploy weather --project-ref <project-ref>
supabase functions deploy rates --project-ref <project-ref>
supabase functions deploy climate --project-ref <project-ref>
supabase functions deploy llm --project-ref <project-ref>

# 可选：通过 Supabase secrets 配置服务端密钥
supabase secrets set LLM_API_KEY=<secret> --project-ref <project-ref>
```

Edge 侧未捆绑 SDG 快照，`climate` 的 `sdg` 路由返回 `snapshot_missing`；其余八条气候路由可用。LLM 为可选部署，未配置密钥时 `exchange` 返回 demo 语义。

## 核心文件边界

| 路径 | 职责与修改约束 |
|---|---|
| `serve.mjs` | 静态托管、健康检查、离线桩、GE 专属代理、气候与 LLM 路由注册；出站 URL 经白名单和公网地址校验 |
| `supabase/functions/weather/core.mjs` | 天气核心；与 Node/Deno 共享，修改需两端验证 |
| `supabase/functions/weather/index.ts` | Deno 入口，仅包装核心逻辑 |
| `supabase/functions/rates/core.mjs` | 汇率核心及兜底；与 Node/Deno 共享 |
| `supabase/functions/rates/index.ts` | Deno 入口 |
| `supabase/functions/climate/core.mjs` | 九条气候路由、统一契约、阈值、缓存、熔断与快照注入；服务端密钥只从环境变量读取 |
| `supabase/functions/climate/index.ts` | Deno 入口；Edge 无 SDG 快照 |
| `supabase/functions/llm/core.mjs` | LLM 密钥交换、对话、provider/模型白名单、限流、SSE 与错误脱敏 |
| `supabase/functions/llm/index.ts` | 可选 Deno 入口 |
| `supabase/functions/shared/samples.mjs` | Node 与预览共用的样例签名匹配和重放实现 |
| `src/locales/` | 旧页六语资源，旧页删除后已无消费者；当前产品双语文案在 `app/src/i18n/` |
| `data/samples/` | 冻结上游样例及 manifest，不手工伪造 |
| `data/climate/` | 版本化 SDG 快照；国家数量见快照 manifest |
| `data/demo-source/` | 当前演示底图 / 8 城 / 英文覆盖层唯一数据源，由 `work/extract-demo-data.mjs` 生成运行时资产 |
| `work/fetch-vendor.mjs` | 本地依赖下载与 SHA-256 基线维护 |
| `work/pack.mjs` | 打包边界、疑似密钥、体积与 CRC 检查；不代替人工审查 |

## 开发规约

- 最小化改动：只改任务相关文件，不顺手重构，不修改其他 Agent 的文件，不删除未授权文件。
- 保持单文件前端和共享 core 架构；共享 `core.mjs` 仅使用 Web 标准 API，不引入 Node/Deno 专有运行时 API。
- 新增数据源先登记 `DATA_SOURCES.md`，再实现代理、前端调用和归因；保留许可证与来源信息。
- 新增气候能力沿用统一契约，保留 `sources`、`as_of`、`disclaimer`、`assessment_status`、`data_mode`、`missing` 等字段；证据不足不得降级成低风险。
- 修改设置时同步 HTML 控件、事件处理、`store` 键、默认值、非法值回退和中英文案；当前产品只有 `sentinel.locale` 与 `sentinel.amap-keys.v1` 两个本机键，**不存在 `earth.` 前缀的设置键**，新增设置项不得引入该前缀。
- 修改预览逻辑时同时考虑 stub 与 server 模式；不得在 server 透传分支剥离密钥或改变真实服务器语义。
- 构建产物、生成资源、模板和冻结数据不手工编辑；通过对应生成脚本重建。
- 涉及 UI、交互或渲染的改动须在目标浏览器实际验证；静态检查、类型检查或旧运行记录不等于功能验收。

## 归档能力禁用清单

`/legacy` 旧页已于 2026-12-09 删除（提交 `269005b`）。它携带的能力**不属于当前产品承诺**，不得因旧文档、旧分享链接或旧截图存在而重新引入 `app/` 与 `workbench/`。当前产品的技术口径是：Vue 3 + Vite 单页、高德 JS API 2.0 3D 地图、LOCA 2.0 图层、浏览器直调 REST v3、`app/src/domain/site` 单一判定源。

| 归档能力 | 状态 | 机器断言 |
|---|---|---|
| `earth.*` 设置键（`earth.lang` / `earth.res` / `earth.style` / `earth.ma_profiles` / `earth.ge_layers_v2` 等）与 6 个 `earth.amap_*` 开关 | 已删除，主链路零读写 | `work/check-build.mjs`、`work/check-controls.mjs`（判据共用 `work/lib/guard-patterns.mjs`） |
| `GLCustomLayer` 共享 WebGL 上下文 | 已删除，主链路零引用 | `work/check-build.mjs` |
| WebGPU → WebGL2 → WebGLRenderer 与 TSL → GLSL 降级链 | 已删除 | 无（人工把关；引入前须重新评估） |
| 大气光晕、晨昏线等地球着色效果 | 已删除 | 无（人工把关） |
| Three.js / Cesium 多引擎并存与「三视图互斥 + HUD 让位」规则 | 已删除；Three.js 仅限 `app/src/demo/globe/` 现有地球 | `work/check-view-machine.mjs`（组件层不得持有互斥第二真源） |
| 21 个语音工具与实验性问答 | 已删除 | 无（人工把关） |
| 多底图 / 路况 / 图层开关与视图级两键 | 已删除 | `work/check-controls.mjs`（设置面板不得出现 legacy/归档类 i18n 键） |
| `GE_LAYER_DEFS` / `GE_LOADERS` / `geLoad*()` 图层注册表与 `ge_layers_v2` 下标兼容 | 已删除，无消费者 | 无（人工把关） |
| `maRegisterTool` 工具注册表与六语文案 | 已删除；当前产品双语在 `app/src/i18n/` | `app/src/__tests__/i18n.spec.ts`（中英 key 集合相等） |

三条底线：

1. **不得为对齐旧文档而新建目录层级。** 文档里的 `app/src/app/`、`app/src/platform/amap/` 在本仓库不存在；地图层在 `app/src/map/`，状态机在 `app/src/composables/viewMachine.ts`，埋点在 `app/src/telemetry.ts`。按实际结构落位，不按旧文档字面新建重复实现。
2. **不得引入新的渲染引擎。** 不引入 Cesium / WebGPU / GLCustomLayer；Three.js 不得进入工作台主链路（`app/src/views/`、`app/src/components/`、`app/src/map/`），仅 `app/src/demo/globe/` 现有地球可继续使用。
3. **不得重建视图互斥。** 相机态、舞台态、面板栈的唯一真源是 `viewMachine.ts` 的 reducer；组件层不得用 `ref` / `let` 持有第二真源（`check-view-machine.mjs` 的 R1/R1b/R2/R3 会拦截）。

能力边界的完整台账见 `work/AMAP-CAPABILITY-MATRIX.md`；已移除能力的许可与隐私理由见 `LICENSE-NOTES.md` 第三节。

## 密钥安全禁令

Agent 不得读取、展示、复制、记录、上传或转发真实密钥值，包括 `.env` 内容；不得把密钥写入源码、文档、日志、截图、样例或响应，不得发送到对应功能上游以外的任何目标。

- 用户密钥仅在既有代码通路中流动：用户浏览器界面 → 本机代理 → 对应功能上游；Agent 不参与。
- 服务端密钥只从环境变量读取；录制样例时禁用密钥子源，拒绝录制 URL 含 token/key 形态参数的响应。
- 日志只允许 provider、模型、会话哈希等非敏感字段；上游错误出站前必须脱敏。
- 不得为了“检查配置”读取 `.env`。只允许使用变量名、占位符和 `.env.example`。

详细模型与处置流程见 `SECURITY.md`。

## 验证范围

```bash
# 文档改动后的基础验证（只跑当前产品链路）
npm run validate
npm run check:demo-data
npm run check:offline:demo
npm run workbench:test

# 按改动范围选择的现有检查
npm run check:vendor
npm run check:backend
npm run check:climate
npm run check:business
npm run check:llm
node work/fetch-climate-data.mjs --check
node work/pack.mjs --dry-run
node --test work/check-pack.mjs
```

- `npm run validate` 等于 `check-build + check-demo-data + check-docs + check-controls + check-view-machine`，只覆盖当前产品链路，不是全量测试套件。其中 `check-build` 另含「源码不出现 `earth.*` 键与 `GLCustomLayer` 标识」的静态断言，`check-controls` 锁死设置面板控件形态，`check-view-machine` 拦截组件层互斥第二真源。
- 旧页及其 `legacy:*` 命令、`work/legacy/` 脚本已于 2026-12-09 删除，不再可用。
- `check:climate`、`check:llm` 默认只跑确定性单测；对应脚本不带 `--no-integration` 时才包含集成检查。`check:business` 只跑 `business-model.mjs` 的纯计算单测（无网络、无 DOM），属历史口径，非当前判定。
- 打包前必须审查 `--dry-run` 清单；打包器会跳过环境文件、`.git/`、`node_modules/` 与本地 Agent 状态目录，但不会自动排除日志、PDF/PPTX 或带日期的 GUI 审计截图目录。
- 只报告本次实际执行且成功的结果，不预填测试通过数、预览字节数或打包文件数。
- 两模式结论一致：同一任务快照在工作台与演示模式各跑一次 `app/src/domain/site`，硬门槛通过／失败项、推荐候选与评分须深度相等；不等时演示模式内容区亮「结论漂移」红标并写 `?ge_debug` 日志（`parity-drift`），快照本身不同只报「快照不同」，不得当作漂移。
- 演示模式不注入判定字段：演示只消费域层输出（`demoTaskView()`），不得写入判定输入、补造证据或另立结论；任何演示侧"结论"必须与工作台逐字一致。
- 演示叙事分镜：六格时间轴（`app/src/demo/storyboard.ts`）只驱动镜头、选中项与图层显隐，报告文字一律由 `buildReport()` 产出；分镜可随时复位，复位后不残留图层与报告面板。
- 模式切换只改 URL 的 `mode` 参数（`?mode=demo`），刷新后停留在当前模式；两种模式用 `KeepAlive` 缓存，切走时必须自己收掉定时器、全局监听与进行中的请求（`onDeactivated`），不能只靠 `onBeforeUnmount`。
- 演示样式（`app/src/demo/demo.css`）含 `.mark` / `.note` / `.subtitle` 等全局类名，统一入口**不得静态导入**，只能经 `app/src/demo/lazy.ts` 按模式注入与卸载，否则会污染工作台视觉。
- 归因与审图号：底图归因固定为 `app/src/map/compliance.ts` 的 `© 高德地图(AutoNavi)` 并常驻地图右下角；审图号无可核实来源时 `MAP_APPROVAL_CODE` 保持 `null`、界面与导出件只显示「审图号待核实」，不得填号或推断。
- 文档只保留入口、环境、安全、数据、许可、合规与能力清单类文档；阶段交付报告、验收记录、会话计划不入门仓库，需要复核时以命令实际输出为准。
- 删除或改名任何被 `docs/文档索引.md` 引用的文件，必须在同一改动内更新该索引与 `README.md` 的文档索引段，并跑 `npm run check:docs` 确认通过。
- 高德能力唯一台账是 `work/AMAP-CAPABILITY-MATRIX.md`：新增能力先改台账（文件 + 函数名锚点），再写实现与文档；旧页已删除，不再有「旧页能力只作对照」这回事。

## 仓库与恢复

当前目录是 Git 仓库，分支 `main`，远端以 `git remote -v` 实际输出为准；`.gitignore` 已受跟踪，忽略本地 Agent 状态目录、`.env` / `.env.*`（保留 `.env.example`）、`*.log`、审计截图目录与 `node_modules/`，演示离线包也按忽略规则不入库。2026-12-04 的副本曾不含 `.git/`，该副本的旧页与六语 JSON 备份放在仓库外的 `../纤璐-城市气候风险哨兵-基线-2026-12-04/`；当前仓库已恢复 Git，且**没有打任何 tag**，回滚锚点以 `git log` 的提交记录为准。

删除或改写文件前先 `git status` 确认没有他人未提交改动，不使用 `git reset --hard`、`git clean -fd` 等破坏性命令清除未知状态；历史重写与 force push 属不可逆操作，须先取得确认。仍未建立仓库属性文件与 Agent 忽略配置；Supabase 本地配置与 GUI 运行依赖目录当前也不存在，不得把依赖这些配置的旧流程写成可用步骤。
