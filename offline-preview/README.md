# 单文件离线包

本目录里的两个 HTML 都是**构建产物**，且被 `.gitignore` 忽略、当前工作区未生成：先跑对应构建命令，文件才会出现。

**当前主交付是 `高德空间智能商业决策哨兵-演示离线版.html`**：先 `npm run offline:build`，再双击即可看三维地球、8 城与长沙三选一判定，无需 Node、安装或联网。

## 当前演示离线版

- 内容：演示模式（三维地球 + 长沙三选一展签 + 判定）；不包含工作台与 `/api/*`。
- 打开：`file://` 双击，零外联；不加载在线地图，页面会提示用 `node serve.mjs` 查看。
- 构建：`npm run offline:build`（`work/build-offline.mjs`，从 Vite 演示入口内联 JS/CSS 与 176 要素/8 城数据）。
- 校验：`npm run check:offline:demo`（静态内联 + Edge `file://` 实测 12 项）。
- 该文件由 `work/build-offline.mjs` 维护；旧页构建只重建旧预览，不删除它。

## 历史旧页离线预览（归档）

**先 `npm run legacy:build:preview` 生成 `高德空间智能商业决策哨兵-离线预览.html`，再双击即可演示**——无需 Node、无需安装、无需联网。

### 这是什么

- 旧页（`legacy/index-2026-12-05.html`，经 `node serve.mjs` 运行）的单文件预览构建产物，仅用于回滚对照，不再作为主交付。
- 预览版保留真实 `core.mjs` 的参数校验、白名单、风险契约、熔断与缓存逻辑；只替换数据源，不放宽校验。
- 完整在线能力请运行当前主入口：`node serve.mjs` → http://localhost:8787 。

## 旧页预览运行模式（历史）

| 打开方式 | 数据与智能体 |
|---|---|
| `file://` 双击 | 使用内联冻结样例与本地规则规划器，LLM 路由为 demo 语义；不访问网络 |
| HTTP + 主版本服务器 | `/api/health` 识别成功后，`/api/*`（包括 `/api/llm/*`）透传真实服务器；数据与 LLM 能力由服务器配置决定。**唯一例外是高德通道**：`/api/amap/*` 仍走本地冻结样例（预览产物排除在线代理，避免把服务端 Key 带出浏览器） |
| HTTP 静态托管 | 健康探测失败后使用内置离线桩，行为与 `file://` 相同 |

## 旧页预览版边界（历史）

- **数据**：冻结样例由 `work/legacy/build-sample-data.mjs` 录制，保留原始时间戳与采集时间；样例未覆盖的上游在桩模式下如实返回不可达，不伪造数据。
- **高德地图与出行**：冻结样例由 `work/legacy/build-amap-samples.mjs` 录制，清单与项数以 `data/samples/amap/manifest.json` 为准（旧页登记为 12 核心 + 3 唤端），四态标注为 `realtime / cached / frozen-sample / unreachable`；预览版不含在线 MCP 代理与 CLI，`/api/amap/*` 恒本地重放，未覆盖的工具/参数返回 `unreachable`；设置面板里的高德开关在 `file://` 下全部置灰。
- **智能体**：默认九步——先用 `amap_geo` 落户名锚点，再执行温度、空气、洪涝、气旋、地震、野火、灾害事件七类与 SDG 国家背景，之后按锚点派生周边检索与路径；七灾种展示风险或证据状态，洪涝当前不评级，SDG 为国家层面背景。
- **上帝视角**：预览版不含上帝视角，请运行主版本体验。
- **渲染**：预览版内联 Three.js WebGL 构建，不使用 WebGPU；主版本优先 WebGPU/TSL，失败后降级到 WebGL2。
- **CDN**：预览版禁用 CDN 回退；`file://` 打开时保证零 HTTP/HTTPS 外联。

## 打开方式

1. **双击** 已生成的 `高德空间智能商业决策哨兵-离线预览.html`（`file://` 直开，零环境）。
2. 或经主版本本地服务器：`node serve.mjs` 后打开 `http://localhost:8787/offline-preview/高德空间智能商业决策哨兵-离线预览.html`。服务器可达时 API 请求会透传真实服务；上帝视角仍禁用，CDN 回退仍禁用。
3. 任意纯静态托管同样可用；健康探测失败时自动进入内置离线桩。

> 容器镜像按 `.dockerignore` 排除 `offline-preview/`，预览版不随镜像分发，仅宿主目录可用。

## 维护

- 纯构建产物，**禁止手工编辑**：`node work/legacy/build-standalone.mjs` 只重建旧页产物（保留当前演示离线版）；
  `node work/legacy/build-standalone.mjs --check` 重建期望产物并与现存文件逐字节比对，漂移即非 0。
- 浏览器要求：Chrome/Edge ≥ 111、Firefox ≥ 115、Safari ≥ 17。
