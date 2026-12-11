# 密钥处理说明（SECURITY）

本项目的密钥模型与边界约定，以及本仓库可直接执行的密钥扫描与处置流程。

## 1. 当前产品（无后端）密钥模型

当前统一入口 `/workbench/`（含 `?mode=demo` 演示模式）不依赖服务端，高德凭证由使用者在页面「设置 → 高德密钥」填入：

| Key | 可见性 | 存放位置 | 说明 |
|---|---|---|---|
| JSAPI Key（Web 端） | 浏览器可见，属公开标识 | `localStorage` 键 `sentinel.amap-keys.v1` | 必须配置域名/Referer 白名单与 API 范围 |
| JSAPI 安全密钥 | 浏览器可见（官方前端通道） | 同上 | `app/src/map/loader.ts` 加载前设 `window._AMapSecurityConfig` 的 `securityJsCode`；`security-probe.ts` 加载后校验，失败归因 `SECURITY_FAILED` 并降级坐标列表，不静默重试 |
| Web 服务 Key | 随请求出现在 URL 中 | 同上 | 无后端固有代价：缓解手段为控制台配额上限、Referer 白名单、演示后重置 |

- 三者都不进源码、构建产物、文档、截图与分发 ZIP；浏览器清站点数据会一并清掉。
- `serve.mjs` 的代理通道（`/_AMapService/*`、`/api/amap/*`、`/api/llm/*`）被启用时才从环境变量读密钥，本节第 1.1 节与第 7–8 节描述的就是这条通道；当前产品不依赖它。
- 静态托管下唯一还会探测的同源接口是 `/api/license`，它只返回许可状态，不涉及任何密钥。

## 1.1 旧页与服务端通道的密钥模型（历史记录，旧页已于 2026-12-09 删除）

> 以下三类划分原适用于已删除的 `legacy/index-2026-12-05.html` 与本地代理模式，仅作历史留档；当前产品请按第 1 节执行。

| 类别 | 密钥 | 存放位置 | 通路 |
|---|---|---|---|
| 服务端密钥 | `CLIMATE_FIRMS_MAP_KEY`、`CLIMATE_WAQI_TOKEN`、`LLM_API_KEY`、`AMAP_MCP_WEB_SERVICE_KEY`、`AMAP_WEBSERVICE_KEY`、`AMAP_SECURITY_KEY`、`AMAP_SECURITY_JS_CODE` 等 | `.env` 或进程环境变量；`.env` 已被仓库 `.gitignore` 忽略且不受跟踪 | 仅由对应服务端工具在内存中读取并转发给功能上游；不落盘、不写日志、不回传浏览器。高德 JS API Key（`AMAP_KEY` / `AMAP_JSAPI_KEY`）会暴露给浏览器，不等同于服务端秘密，必须配置域名/Referer 白名单、API 范围和配额 |
| 用户密钥 | NASA FIRMS MAP_KEY、OpenAI `sk-`（语音问答）、LLM 自带密钥 | 用户浏览器 localStorage：`earth.ge_key_firms`、`earth.ge_key_openai`、`earth.ma_key`（逻辑键 `ge_key_firms` / `ge_key_openai` 由 store 添加 `earth.` 前缀） | 长期密钥仅经 `x-ge-key` 交给本机 `serve.mjs` 换取功能或短期令牌；后续 `/api/llm/chat` 的 `authorization` 携带 Bearer 短期令牌。正式长期密钥不回传浏览器、不落盘 |
| 无密钥公开数据 | Open-Meteo、USGS、GDACS、NHC、CelesTrak、NIFC、OSRM 等 | — | 浏览器直连或本机代理白名单中转，出站 URL 统一过 `assertPublicHttpUrl`（拒绝环回/私有/保留地址） |

要点：

- 短期令牌：LLM 对话使用 30 分钟 HMAC 短期令牌（`/api/llm/exchange` 换发），长期密钥不出服务端。
- 日志与错误详情只允许 provider/模型/会话哈希等非敏感字段；上游错误出站前过 `scrubKey` 撇除密钥形态字符串。
- 录制离线样例（旧页录制脚本已删除）时自动禁用密钥子源，URL 含 `token/key` 形态参数的响应一律不落盘——样例文件中不存在密钥。
- **高德 MCP 通道（`/api/amap/*`）的 Key 边界**：Key 只由 `serve.mjs` 在服务端内存读取并拼进上游 URL；`/api/amap/status`、`/api/health.amap` 与所有错误响应只给 `configured: true/false`，不回显 Key 值、前缀或长度。出站端点过 `assertPublicHttpsUrl`（仅 https 公网，拒绝环回/私网/`http:`）；所有出站错误文本先过 `scrub()`（抹掉 `key=` / `token=` / `apikey=` 参数值）再返回。上游请求与响应**不落盘**；`work/build-amap-samples.mjs` 只保存工具结果本体与 `captured_at`，端点记 `https://mcp.amap.com/mcp`（不含 query），录制后 `--check` 会断言环境 Key 未出现在任何样例文件中。
- **预览产物**（旧页构建器已删除）：原 `work/legacy/build-standalone.mjs` 把 `/api/amap/*` 恒指向本地样例重放，且结构断言禁止产物出现 `mcp.amap.com`、`AMAP_MCP_WEB_SERVICE_KEY`、`AMAP_MCP_URL`、`AMAP_WEBSERVICE_KEY`、`@amap-lbs/amap-gui`，因此单文件预览不含在线代理、CLI 与任何 Key 变量名。

## 2. 自动化 Agent 的硬性禁令（详见 AGENTS.md）

Agent（自动化编码助手）不得读取、展示、复制、记录或转发真实密钥值（含 `.env` 内容）；不得将密钥发送到对应功能上游以外的任何目标；文档、日志、截图与响应同样不得包含真实密钥。运行时数据通路（用户界面 → 本机代理 → 上游）是既有代码行为，Agent 无需也不得参与。

## 3. 仓库卫生

- 当前目录是 Git 仓库，`.gitignore` 已受跟踪，覆盖 `.env` / `.env.*`（保留 `.env.example`）、`*.pem` / `*.key` / `*.p12` / `*.pfx` / `*.jks` / `id_rsa*`、`*.log` / `*.tmp`、`work/ui-audit-*/`、`gui-test-screenshots/`、本地 Agent 状态目录（`.mimosa/`、`.zcode/`、`.qoder/`、`.clawhub/`、`skills/`）与 `node_modules/`。尚未建立 `.gitattributes` 与 `.zcodeignore`。
- `pack.mjs` 的排除规则独立于 `.gitignore`：环境文件（保留 `.env.example`）、`.git/`、`node_modules/`、本地 Agent 状态目录（`.mimosa/`、`.qoder/`、`.zcode/`、`.clawhub/`、`skills/`）、`*.zip` 与 `w3c-result.json` 不入库；但**不会**自动排除日志、PDF/PPTX 或 GUI 审计截图目录（如 `work/ui-audit-*`），交付前必须审查清单。
- 忽略规则只对未跟踪文件生效，不会自动把已入库的文件移出历史。新增私密文件形态时先补 `.gitignore`，再用 `git check-ignore -v <路径>` 核验；提交前检查 `git status` 与 `git diff --staged`。
- **忽略规则不等于密钥保护完成。** 高德凭证提交前必须逐项复核：`git check-ignore -v .env .env.local node_modules .clawhub skills`；`git status --short`；`git diff --staged`；并人工检查 `.env.example` 只有空值、命令行/日志/截图未回显 Key、ZIP 清单不含 `.env` 与本地技能安装目录。`pack.mjs` 现有正则主要识别 `sk-` 形态，不能据此宣称高德 Key 已被自动扫描覆盖。
- `amap-gui` 是本地 Electron 容器，只允许绑定环回地址；不要把 GUI 端口暴露到不可信网络。JS API Key 与安全密钥分开保管：走服务端代理通道时安全密钥不得写入前端代码；走当前无后端通道时只能经官方 `securityJsCode` 配置，并接受其浏览器可见性。

## 4. 密钥扫描命令

> 本仓库已初始化 Git，以下历史扫描命令可直接执行。`vendor/`、`data/samples/`、`offline-preview/` 含大量已知的 SHA-256 与十六进制字符串，扫描时须按路径排除后再判读命中项。

工作区扫描（推荐 gitleaks，检测 150+ 种密钥模式，含熵值启发式）：

```bash
# 工作区 + 全部 git 历史
gitleaks detect --source . --redact -v
# 或仅扫描当前文件系统
gitleaks detect --source . --no-git --redact -v
```

> gitleaks v8.19+ 另有 `git` 子命令（只扫提交历史），但它用位置参数而非 `--source`；本机未安装该版本、参数形态未实测，故此处不作为推荐入口。

或 trufflehog（含历史与 verify 能力）：

```bash
# 含提交历史
trufflehog git file://. --only-verified
# 当前文件系统
trufflehog filesystem . --only-verified
```

零依赖手工兜底（模式化正则）：

```bash
# 工作区检索；vendor/、data/samples/、offline-preview/ 含大量已知 SHA-256/十六进制误报
git grep -I -nE '(sk-[A-Za-z0-9]{20,}|[0-9a-f]{32,}|AKIA[0-9A-Z]{16}|xox[baprs]-[A-Za-z0-9-]{10,})' \
  -- ':(exclude)vendor' ':(exclude)data/samples' ':(exclude)offline-preview'

# 以下两条检查历史引入/删除过这些模式的提交
git log -S 'sk-' --oneline --all
git log -S 'MAP_KEY=' --oneline --all
```

> 正则命中不等于确认泄露；必须人工核查，并结合 `git log -S` 判断字符串是否仍存在于当前工作区、还是只留在历史提交中。

## 5. 发现密钥后的处置流程

> 吊销与轮换永远先于任何 Git 操作。本仓库已初始化 Git，下列命令可直接用于确认暴露面。

1. **立即吊销**：在上游服务商控制台（FIRMS / OpenAI / LLM 服务商…）吊销或禁用该密钥——这是第一优先级，先于任何 Git 操作。
2. **轮换**：签发新密钥，更新本地 `.env`（不入库），确认新密钥未出现在任何会提交的文件中。
3. **评估暴露面**：`git log -S '<密钥前缀>'` / `gitleaks detect` 确认密钥进入过哪些提交、是否曾被推送到远端；视暴露范围通知必要的相关方。
4. **清理历史**（确认需要时）：使用 `git filter-repo`（或 BFG Repo-Cleaner）重写历史移除密钥文件/字符串。历史重写会改变其后全部提交哈希，需与所有协作者协调 force push 与重新克隆，属不可逆高风险操作，执行前必须确认远端状态并留存一份克隆备份。示例：
   ```bash
   pip install git-filter-repo
   git filter-repo --invert-paths --path .env        # 移除整文件
   git filter-repo --replace-text <(echo 'sk-xxxx==>')  # 或按值替换
   ```
5. **复盘加固**：确认 `.gitignore` 覆盖该文件形态、`.env.example` 登记变量名、提交钩子（如 gitleaks pre-commit）按需启用。

## 6. 已知边界（如实声明）

- 本地 `serve.mjs` 为开发/演示服务器，当前只监听 `127.0.0.1`；仍请勿将端口主动暴露到不可信网络。
- 离线样例（`data/samples/`）为构建期冻结的真实上游公开数据快照，不含任何密钥；仅供演示，页面横幅标注“不可用于真实决策”。
- **高德兼容通道不保证可用性（旧页）**：`/api/amap/*` 是否可用取决于 Key 的**服务平台**（必须是「Web 服务」）与配额。用 JS API 平台 Key 调 MCP 会稳定返回 `USERKEY_PLAT_NOMATCH`，本项目如实映射为 `502 amap_tool_error` + `data_mode: "unreachable"`，不重试、不降级造假数据；当前工作台直调 REST，失败同样落 `unreachable` 并写 `rest` 槽原因码。
- **扫描覆盖有限**：`pack.mjs` 仓库卫生正则主要识别 `sk-`、`AKIA`、`xox*` 与 32 位以上 hex 形态。高德 Key 若为 32 位 hex 会被 `[0-9a-f]{32,}` 命中，非 hex 形态则无法被现有正则识别——提交前仍须人工复核 `git diff --staged`、日志与截图，不能仅凭脚本通过就宣称“无密钥泄漏”。

## 7. 高德 JS API 2.0：密钥与 serviceHost 代理（2026-12-01 新增 · 仅服务端代理通道）

> 本节原描述已删除的 `legacy/` 归档页与本地代理模式（`/_AMapService` 由 `serve.mjs` 追加 `jscode`）。当前统一入口走官方 `securityJsCode` 前端通道，见第 1 节。

1. **四类密钥的分工**。`AMAP_MCP_WEB_SERVICE_KEY`（Web 服务）、`AMAP_JSAPI_KEY`（Web端 JS API）、`AMAP_SECURITY_JS_CODE`（JSAPI 安全密钥）、`AMAP_KEY` / `AMAP_SECURITY_KEY`（CLI/GUI 原生变量）。键名与用途不可互换：把 Web 服务 Key 填进 JSAPI 位会稳定返回 `USERKEY_PLAT_NOMATCH`；反过来把 JSAPI Key 用于 `/api/amap/*` 同样会平台不匹配。
2. **securityJsCode 不走前端**。服务端不做任何明文下发：`serve.mjs` 把 `jscode` 拼接在上游查询串上。浏览器侧只拿到 `window._AMapSecurityConfig = { serviceHost }`（**不含** `securityJsCode`），响应体、日志与错误详情都不含该值。
3. **serviceHost 由服务端代理**。`/_AMapService/*` → `restapi.amap.com` 只放行 `/v3|v4/<段>` 白名单路径，拦截目录穿越与协议注入；`/_AMapStyles` → `webapi.amap.com/v4/map/styles` 原样转发调用方既有 query，不自造参数。两段均只接受 GET/HEAD，上游超时 8s，失败返回 `upstream_unreachable`，不伪造数据。
4. **忽略规则不等于密钥保护完成**。`.gitignore` 只覆盖 `.env` 这一文件形态；提交前仍须 `git status`、`git diff --staged` 人工复核，并注意 `pack.mjs` 的正则只能命中特定形态。
5. **注入面的残余风险**。Web端 Key 与 `serviceHost` 会随主版本页面响应注入（`Cache-Control: no-store`），这是 JSAPI 的前端契约所必需，且该 Key 属公开标识；预览产物不含该注入块。部署到 localhost 以外时必须改为 HTTPS 反向代理同构转发，不能照搬 `http://127.0.0.1:PORT` 写法。
6. **自检请求同样会暴露 Key（S1 新增）**。设置页「自检」按钮会真实请求高德一次（JS API 侧跑 `security-probe` 的最小 `DistrictSearch`，REST 侧发一次最小 `maps_geo`），因此**自检期间 Key 与安全密钥的暴露面与正常采集完全相同**，不因「只是检查一下」而更安全。这是纯前端架构的固有代价，不可通过任何前端手段消除；缓解仍只有控制台配额上限、Referer 白名单与演示后立即重置。自检本身不写任何持久化状态，也不把 Key 写入日志或事件（埋点的凭证字段剔除见 `app/src/telemetry.ts` 的 `SECRET_FIELD_RE`）。
7. **自检不主动加载 JS API SDK**。JS API 侧只复用页面已加载的 `window.AMap`；未加载时如实返回 `NOT_CALLED`（界面提示「保存后刷新页面再自检」），既不替用户承担加载整个 SDK 的代价，也不在用户尚未决定使用地图时凭空发起网络请求。

## 8. CLI / GUI 转发（serve.mjs `/api/amap-gui/*`，2026-12-01 新增 · 旧页归档通道，旧页已删除）

> 本节原适用于旧页与本机 `amap-gui` 容器；当前统一入口不调用 `/api/amap-gui/*`。

1. **只做转发，不做代理执行**。`/api/amap-gui/status` 与 `/api/amap-gui/run` 仅 `spawn` 本机已安装的 `amap-gui` CLI，参数来自页面上的固定指令模板；Web 端**不开放** `start` / `stop`，容器生命周期始终由使用者自己在终端执行。
2. **同源 + 令牌双闸**。请求必须带 `x-ge-amap-gui-token`（`randomBytes(16)` 生成的 32 位 hex，只注入同源页面、不落 localStorage），且来源必须是本机环回地址、Origin 必须与本机 Host 同源；不满足分别返回 403 `forbidden_host` / `forbidden_token` / `forbidden_origin`，不泄露比对细节。请求体上限 16KB（超出 413 `body_too_large`）；`status` 只走 `GET /api/amap-gui/status`，在 `run` 里传 `cmd=status` 返回 400 `use_get_status`。
3. **参数白名单**。`cmd` 只允许 `status`、`getLastEvent`、`mapState`、`searchPOI`、`route`；`mapState` 的 `action` 只放行 `get`（`set` 会改容器状态，未实测也不开放）；`route.type` 只放行 `driving`，`riding` 与 `walking` 均未实测，一律返回 400 `type_unverified:<值>`，缺省也按实测值 `driving` 下发；`radius` 限 1–50000 米，坐标必须能解析为合法经纬度，关键词与城市名做长度与字符集限制。越界或未知值一律 400，附 `allowed` 列表。
4. **资源与输出边界**。单并发、最小间隔 1500ms、60s 内最多 6 次（超出 429）；子进程 20s 超时后 kill 并返回 504；stdout/stderr 合计截断到 8KB（超出 413 语义）；日志经 `amapGuiScrub` 脱敏（`key/token/secret` 值与本机 32 位 hex 全部替换为 `[redacted]`）。
5. **失败不伪造**。CLI 未安装或容器未运行时，返回 `501` / `502 container_not_running`，并把 CLI 原文提示（如 `Run: amap-gui start`）转成「下一步」文案；页面明确写「未取得结果：不补造数值」，不把取不到写成低风险或低热度。
6. **产物隔离**。CLI 入口路径只出现在服务端注入的 `__GE_AMAP_GUI__` 配置块中；单文件预览会剥掉该块，`build-standalone.mjs` 另有结构断言「预览产物不得残留 `@amap-lbs/amap-gui`」，防止把桌面 CLI 带进 `file://` 分发件。

## 9. 旧页改名阶段的安全复核（2026-12-04，历史记录）

> 本节是已删除旧页的安全记录，不代表当前产品；当前产品的密钥模型见第 1 节。

1. **品牌位不引入外链**。`#brandMark` 与首屏 `.bizKicker` 只用内联 SVG 与文本，没有 `<img>`、没有第三方域名、没有 `href`；`brand.note` 的商标声明同样走语言包文本。改名前后的外链清单不变，`pack.mjs --dry-run` 的仓库卫生检查照常覆盖。
2. **Key 仍只经 serviceHost 代理（旧页）**。`AMAP_JSAPI_KEY` / `AMAP_SECURITY_JS_CODE` 的分工未变：前端只拿 `window._AMapSecurityConfig = { serviceHost }`，`jscode` 在服务端拼接，不进响应体、日志与错误详情；`AMAP_MCP_WEB_SERVICE_KEY` 只在 `serve.mjs` 读取，从不写进页面。当前工作台用 `securityJsCode` 前端通道，按第 1 节口径。
3. **预览产物零外联、无配置块**。`build-standalone.mjs` 继续剥离 JSAPI 注入块、CLI 配置块与代理配置；品牌位在离线预览中可见，但不带任何在线能力。首访演示态在 `file://` 下由 `amap3dSupported()` 判定为不可用并置灰，不会尝试联网。
4. **新增的本地存储键不承载敏感值**。`amap_demo_seen`、`amap_jsapi_3d` 只存 `on/off` 之类的开关标记，不含 Key、令牌或个人数据；`amap_demo_seen` 只用于「首访演示只出现一次」，可由用户清理浏览器存储重置。
5. **档案仍是本机数据**。`ma_profiles` 只存研判结论与证据摘要（来源、时间、数据模式），不含 MCP Key；导出简报与打印页沿用既有脱敏与免责声明。