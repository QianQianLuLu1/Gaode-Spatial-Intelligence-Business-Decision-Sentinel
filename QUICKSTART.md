# 五分钟上手

本页帮助你在本机跑起当前产品：一个产品、两种模式（`/` 工作模式 + `/demo` 演示模式 + 演示离线包）。完整说明见 [README.md](README.md)，环境与接口见 [ENVIRONMENT.md](ENVIRONMENT.md)，旧页历史资产见 `work/legacy/README.md`。

## 1. 启动（约 1 分钟）

要求 Node.js 22 LTS（最低 20.19）。

```bash
npm install
npm --prefix app run build   # 产物到 workbench/（工作台 + 演示双入口）
npm start                    # http://127.0.0.1:8787/
```

Windows 也可双击 `start.bat`，macOS / Linux 可执行 `./start.sh`。只监听 `127.0.0.1`，默认端口 8787，可用 `PORT` 覆盖。

打开后：

| 入口 | 内容 |
|---|---|
| `http://127.0.0.1:8787/` | 302 到 `/workbench/`，工作模式 |
| `http://127.0.0.1:8787/demo` | 演示模式（三维地球 / 8 城 / 长沙三选一） |
| `http://127.0.0.1:8787/legacy` | 2026-12-05 旧页只读归档，仅回滚对照 |

服务检查：

```bash
curl http://localhost:8787/api/health
```

`mode` 为 `online` 或 `mock`，`effective` 表示当前请求实际使用的数据模式。需要服务端代理使用冻结样例时：

```bash
node serve.mjs --offline
```

## 2. 工作模式（约 2 分钟）

1. 打开 `/workbench/`，选择内置任务「长沙茶咖首店三选一」。
2. 看批次结论与三个候选：五一广场 `可开`、洋湖 `补证`、梅溪湖 `放弃`。
3. 点左侧步骤轨的「竞争」「可达」「气候」等步骤，再点「查看证据」打开抽屉，核对 `source / tool / as_of / data_mode` 四行。
4. 点右侧地图，查看候选点、竞品点、商圈多边形或代理圆、到店路径线与图例。
5. 点「报告」进入 `#/report/:id`，向下滚动六段：任务与候选、三候选结论、硬门槛依据、缺证与 override、未纳入链路的输入、下一步动作；可打印，PDF 导出受许可门禁约束。
6. 右上角设置可切 English；界面、展签与报告同步英文。

缺证据时页面写「待补证 / 未取得结果」，不会补 0 分或补坐标；冻结样例带水印，不伪装成实时结论。

## 3. 演示模式（约 1 分钟）

1. 打开 `/demo`，拖动地球旋转、滚轮缩放。
2. 点北京、东京、新加坡、巴黎、伦敦、纽约、里约、悉尼信标看城市展签。
3. 点长沙三选一聚合信标，右侧出现三张候选卡与 `go / supplement / drop`；选中五一广场看硬门槛、缺口与置信度。
4. 演示页与工作台共用 `evaluateTask` 与冻结 `asOf = 2026-12-03`，结论一致。

## 4. 演示离线包（约 30 秒）

```bash
npm run offline:build
# 产物：offline-preview/高德空间智能商业决策哨兵-演示离线版.html
```

`file://` 双击即可，零 HTTP/HTTPS 外联；离线时不加载在线地图，页面会提示用 `node serve.mjs` 查看。旧 `…-离线预览.html` 是 2026-12-05 旧页产物，仅作归档，不再作为主交付。

## 5. 常用检查

```bash
npm run validate          # check-build + check-demo-data + check-docs（当前链路）
npm run check:build       # 构建门禁（项数以输出为准，当前 16 项）
npm run check:demo-data   # 176 要素 / 8 城，0 漂移
npm run check:offline:demo # 离线包 12 项（file://）
npm run workbench:test    # 47 文件 / 226 项测试（以输出为准）
```

`legacy:*` 命令只跑旧页历史断言，不进当前门禁；清单见 `work/legacy/README.md`。

静态托管的入口差异：本地 `serve.mjs` 用 `/demo` 与 `/`（302 到 `/workbench/`）；`GE_STATIC=1` 构建产物的演示入口是 `/demo.html`，工作台是 `/workbench/index.html`（Pages 根目录直接是 `workbench/` 时对应 `/` 与 `/demo.html`）。

## 6. 故障排查

- 页面空白：先确认执行过 `npm --prefix app run build`，`workbench/` 有产物。
- 地图提示未配置 / 加载失败：到页面「设置 → 高德密钥」填 JSAPI Key、安全密钥与 Web 服务 Key（只存本机 `localStorage`）；清站点数据会一并清掉这三项。`.env` 只在启用 `serve.mjs` 代理通道（`/_AMapService`、`/api/amap/*`）时才需要，静态部署不需要。
- 采集全部 `unreachable`：多为 Web 服务 Key 未填或平台不匹配（JSAPI Key 不能用于 REST）；控制台检查配额与 Referer 白名单。
- 旧页问题：`/legacy` 只读归档，不再修；需要旧页断言时用 `npm run legacy:check:*`。
