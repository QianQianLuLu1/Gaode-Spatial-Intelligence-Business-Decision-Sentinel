# 高德地图 CLI 实测笔记

实测日期：2026-12-01。环境：Windows 10、`@amap-lbs/amap-gui` 1.0.3、Electron 28.3.3；Node / npm 版本随本机环境变化，以 `node --version` 为准。

## 安装与依赖

`package.json` 已登记：

```json
"amap:gui": "amap-gui start",
"amap:cli": "amap-gui"
```

并锁定开发依赖 `@amap-lbs/amap-gui@1.0.3`。`npm install` 首次因 Electron 二进制下载连接 `127.0.0.1:443` 被拒绝而失败；改用 Electron 镜像后完成 npm 包安装。npm 11 的安装脚本审批机制 初始未执行 Electron postinstall，随后执行了 `npm install-scripts approve electron@28.3.3` 与 `npm rebuild electron`。本机 `extract-zip` 仅解出部分文件，最终使用同一份已通过 ZIP 完整性校验的官方缓存 `electron-v28.3.3-win32-x64.zip` 完整解压，并补写 `node_modules/electron/path.txt`。该恢复只影响被忽略的 `node_modules/`。

`npm ls @amap-lbs/amap-gui --depth=0` 实测为 `1.0.3`。安装审计报告 3 个依赖漏洞（1 moderate、2 high），主要来自 `electron` 与 `extract-zip`；属本地开发工具，不影响浏览器运行时，暂不自动修复，列为未决项，详见 `npm audit`。

## 官方公开且已实测

### `amap-gui --help`

通过 `npm run amap:cli`（无参数时显示帮助）执行，退出码 0；也可用 `npm run amap:cli -- status` 透传子命令。帮助公开以下命令：

```text
amap-gui status
amap-gui start
amap-gui stop
amap-gui getLastEvent
amap-gui mapState [options]
amap-gui route [options]
amap-gui searchPOI [options]
```

`mapState` 公开参数：`--json`、`--action`、`--center`、`--zoom`、`--rotation`、`--pitch`、`--style`。

`route` 公开参数：`--json`、`--from`、`--from-name`、`--to`、`--to-name`、`--type`、`--waypoints`、`--policy`、`--strategy`、`--city`。

`searchPOI` 公开参数：`--json`、`--keyword`、`--city`、`--center`、`--radius`、`--pageSize`、`--pageIndex`。

帮助明确说明 `--json` 优先于其他选项。

### `amap-gui status`

执行：

```bash
npm exec --silent -- amap-gui status
```

启动前实测：

```json
{"success":true,"data":{"status":"not_running","mapReady":false,"port":18620},"error":null}
```

端口由本次运行分配，不把 Skill 示例中的 `9800` 当作固定值。

### `npm run amap:gui` / `amap-gui start`

执行后输出 `AMapGUI: starting...`，25 秒后返回：

```text
AMapGUI: start timeout
Start timeout: GUI did not become ready within 25s
```

当前进程未注入 `AMAP_KEY` 与 `AMAP_SECURITY_KEY`，因此地图未就绪。超时后环回端口实测：

```bash
curl -sS --max-time 5 -o /dev/null -w '%{http_code} %{content_type}\n' http://127.0.0.1:18620/
```

输出 `405 application/json; charset=utf-8`，证明 GUI 容器已可访问；不能据此声称地图或完整功能已就绪。

### `amap-gui stop`

执行：

```bash
npm exec --silent -- amap-gui stop
```

实测输出 `AMapGUI: stopped`，JSON 状态为 `stopped`。随后对同一端口复测返回连接失败（curl 7），确认容器已关闭。

## 官方公开且已实测（凭证加载续验）

用户授权创建本地 `.env` 后，使用 Node `--env-file` 加载变量，Agent 未读取或输出值：

```bash
node --env-file=.env node_modules/@amap-lbs/amap-gui/dist/cli/index.js start
node --env-file=.env node_modules/@amap-lbs/amap-gui/dist/cli/index.js status
node --env-file=.env node_modules/@amap-lbs/amap-gui/dist/cli/index.js mapState --action get
node --env-file=.env node_modules/@amap-lbs/amap-gui/dist/cli/index.js searchPOI --keyword 星巴克 --city 北京
node --env-file=.env node_modules/@amap-lbs/amap-gui/dist/cli/index.js route --from 北京南站 --to 天安门 --type driving
node --env-file=.env node_modules/@amap-lbs/amap-gui/dist/cli/index.js stop
```

实测结果：

- `start`：退出码 0，`status=running`、`port=18620`、`mapReady=true`。
- 环回地址 `http://127.0.0.1:18620/`：HTTP 405，Content-Type 为 `application/json; charset=utf-8`。
- `mapState --action get`：成功，中心 `[116.397428, 39.90923]`、缩放 11、样式 `normal`。
- `searchPOI`：成功，返回 10 条 POI。
- `route`：成功，距离字段 11424、时间字段 3665、8 个步骤；字段单位以官方契约为准，本笔记不额外推断。
- `stop`：成功；随后状态为 `not_running`，端口连接失败，确认容器已关闭。

`getLastEvent` 与 `mapState --action set` 仍在官方帮助中，但本次未执行。

转发放行范围（与 `serve.mjs` 逐条对齐）：`/api/amap-gui/run` 只接受 `mapState --action get`、`searchPOI`、`route --type driving`、`getLastEvent`；`route` 的 `riding` / `walking` 未实测，一律返回 400 `type_unverified`，缺省值也固定为 `driving`。

## 官方未列明，待核验

- GUI 的固定端口、端口覆盖参数与 host 覆盖参数：官方帮助未列明；本次仅实测随机环回端口可访问。
- `mapState`、`route`、`searchPOI` 的完整 JSON Schema：帮助只列命令行参数，完整字段未公开，待核验。
- 未出现在官方帮助中的其他子命令：不执行、不记录为可用。

## 凭证边界

GUI 原生变量为 `AMAP_KEY` 与 `AMAP_SECURITY_KEY`。续验时用户授权创建本地 `.env`，Agent 未读取或输出值，仅通过 Node `--env-file` 让 GUI 子进程继承环境。`amap-gui` 本身未确认会自动读取项目 `.env`；Node ≥20.6 可使用 `--env-file`，Node 18 需由用户在本机 Shell 配置环境。真实值未进入文档、Git、日志或 ZIP；由于凭证曾出现在对话记录中，建议使用后轮换。
