# 高德 Skill 能力清单

核实日期：2026-12-01。本文件只登记本阶段已安装能力与官方市场条目，不表示业务代码已经接入高德服务。

## 环境与安装结果

| 工具 | 实测版本 | 安装位置 / 入口 |
|---|---:|---|
| Node.js | ≥18（版本随本机环境变化，以 `node --version` 为准） | 满足项目 `engines` |
| npm | 随 Node 安装 | 全局 CLI |
| ClawHub CLI | 0.27.0 | `clawhub` |
| `@lbs-amap/amap-lbs-skill` | 2.0.1 | `skills/@lbs-amap/amap-lbs-skill` |
| `@lbs-amap/amap-jsapi-skill` | 1.1.1 | `skills/@lbs-amap/amap-jsapi-skill` |
| `@lbs-amap/amap-cli-skill` | 1.0.2 | `skills/@lbs-amap/amap-cli-skill` |
| `@amap-lbs/amap-gui` | 1.0.3 | `node_modules/@amap-lbs/amap-gui` |

三个 Skill 均从 ClawHub 的 `@lbs-amap` 官方命名空间安装。裸 slug `amap-lbs-skill` 曾命中多个发布者，已改用完全限定名消歧。`clawhub list` 实测输出：

```text
@lbs-amap/amap-lbs-skill    2.0.1
@lbs-amap/amap-jsapi-skill  1.1.1
@lbs-amap/amap-cli-skill    1.0.2
```

## 能力声明清单

| 市场主项 | 状态 | 用途与边界 |
|---|---|---|
| 位置服务 | 可调用 | 由 `amap-lbs-skill` 提供 POI、周边、路线、旅游规划等能力；需要 Web 服务 Key。 |
| 地图开发 | 可调用 | 由 `amap-jsapi-skill` 提供 JS API 2.0 地图初始化、图层、覆盖物、事件与 LBS 服务编程指导；需要 JS API Key 与安全密钥。 |
| Android Agent | 移动端 SDK 编程技能包，Web 端不调用 | 仅登记，不安装、不执行。 |
| iOS Agent | 移动端 SDK 编程技能包，Web 端不调用 | 仅登记，不安装、执行。 |

官方另列项目：RTOS 地图、高德打车。两者本阶段不调用；具体分发地址官方未列明，待核验。

## 分发地址与凭证变量

| 能力 / 包 | 分发地址 | 原生环境变量 |
|---|---|---|
| 位置服务 Skill | https://clawhub.ai/lbs-amap/skills/amap-lbs-skill | `AMAP_WEBSERVICE_KEY` |
| 地图开发 Skill | https://clawhub.ai/lbs-amap/skills/amap-jsapi-skill | `AMAP_JSAPI_KEY`、`AMAP_SECURITY_JS_CODE` |
| CLI Skill | https://clawhub.ai/lbs-amap/skills/amap-cli-skill | `AMAP_KEY`、`AMAP_SECURITY_KEY` |
| 地图 GUI | https://www.npmjs.com/package/@amap-lbs/amap-gui | `AMAP_KEY`、`AMAP_SECURITY_KEY` |
| 高德 MCP（推荐 Streamable HTTP） | `https://mcp.amap.com/mcp?key=<Web服务Key>` | 项目登记名 `AMAP_MCP_WEB_SERVICE_KEY` |

安装命令：

```bash
clawhub install @lbs-amap/amap-lbs-skill
clawhub install @lbs-amap/amap-jsapi-skill
clawhub install @lbs-amap/amap-cli-skill
```

## 许可与安全备注

- ClawHub 注册表对三个 Skill 均报告 `MIT-0`；`amap-lbs-skill` 本地 `package.json` 又声明 `MIT`，`amap-jsapi-skill` 的 `SKILL.md` 也声明 `MIT`。本阶段保留该差异，未擅自统一，后续再分发前以包内许可文件和官方页面复核。
- 三个 Skill 安装目录与 `.clawhub/` 已被 `.gitignore` 忽略，不进入 Git 暂存区或 ZIP 分发包；它们仍保留在本机供 Agent 加载。
- 真实 Key 只放本地 `.env` 或进程环境。Agent 未读取 `.env`，未输出、记录或暂存任何真实值。
- Skill 只用于能力声明与编写指导；业务接入位置、调用链与未调用项见 `work/CONTEST-CAPABILITY-LIST.md` 第 1 节，前端不 import 任何 Skill 代码。
