# 五分钟上手

本页帮助你在本机跑起当前产品：一个入口、两种模式（`/` 选址工作台 + 同一入口的 `?mode=demo` 演示模式 + 演示离线包）。完整说明见 [README.md](README.md)，环境与接口见 [ENVIRONMENT.md](ENVIRONMENT.md)。

## 1. 启动（约 1 分钟）

要求 Node.js 22 LTS（最低 20.19）。

```bash
npm install
npm --prefix app run build   # 产物到 workbench/（统一入口）
npm start                    # http://127.0.0.1:8787/
```

Windows 也可双击 `start.bat`，macOS / Linux 可执行 `./start.sh`。只监听 `127.0.0.1`，默认端口 8787，可用 `PORT` 覆盖。

打开后：

| 入口 | 内容 |
|---|---|
| `http://127.0.0.1:8787/` | 302 到 `/workbench/`，选址工作台（默认模式） |
| `http://127.0.0.1:8787/workbench/?mode=demo` | 同一入口的演示模式（三维地球 / 8 城 / 长沙三选一） |
| `http://127.0.0.1:8787/demo` | 旧书签，301 到 `/workbench/?mode=demo` |

两种模式在同一个页面里：顶栏的「工作 / 演示」分段控件可直接切换，切换只改 URL 的 `mode` 参数，刷新后停留在当前模式；已选点位与分镜进度在切换时保留。

模式切换行为（S2）：切换会**一次性**关掉打开的对话框、收起抽屉，并把镜头重置到该模式的默认预设（工作台→城区，演示→演示俯冲终点）；任务快照、数据态与选中候选保留，同源判定不重算、不重取数。**地图实例不重建**——两种模式共用同一张 `AMap.Map`（`app/src/map/runtime.ts`）。浏览器后退与 Esc 只退最上层（对话框 → 返回栈 → 面板），**不跨模式**，跨模式必须显式点顶栏。完整契约见 [app/README.md](app/README.md)。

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
5. 点「报告」在工作台内展开六段：任务与候选、三候选结论、硬门槛依据、缺证与 override、未纳入链路的输入、下一步动作（报告是**面板**不是独立页面，地图不卸载）；可打印；**含冻结样例或许可未验时导出 PDF 被禁用**，按钮置灰并说明原因。
6. 右上角设置可切 English；界面、展签与报告同步英文。

缺证据时页面写「待补证 / 未取得结果」，不会补 0 分或补坐标；冻结样例带水印，不伪装成实时结论。

## 3. 演示模式（约 1 分钟）

1. 在工作台顶栏点「演示」（或直接打开 `/workbench/?mode=demo`），拖动地球旋转、滚轮缩放。
2. 点北京、东京、新加坡、巴黎、伦敦、纽约、里约、悉尼信标看城市展签。
3. 点长沙三选一聚合信标，右侧出现三张候选卡与 `go / supplement / drop`；选中五一广场看硬门槛、缺口与置信度。
4. 演示页与工作台共用 `evaluateTask` 与冻结 `asOf = 2026-12-03`，结论一致。
5. 点顶栏「工作」切回工作台：之前选中的候选与步骤保持不变。

## 4. 演示离线包（约 30 秒）

```bash
npm run offline:build
# 产物：offline-preview/高德空间智能商业决策哨兵-演示离线版.html
```

`file://` 双击即可，零 HTTP/HTTPS 外联；离线时不加载在线地图，页面会提示用 `node serve.mjs` 查看。离线包只装演示模式，所以不给「工作 / 演示」切换。

## 5. 常用检查

```bash
npm run validate          # check-build + check-demo-data + check-docs + check-controls + check-view-machine（当前链路）
npm run check:build       # 构建门禁 + 归档能力禁用静态断言（项数以输出为准）
npm run check:demo-data   # 176 要素 / 8 城，0 漂移
npm run check:controls    # 设置面板控件形态 + earth.* 零读写
npm run check:view-machine # 组件层不得持有互斥第二真源
npm run check:offline:demo # 离线包（file://）
npm run workbench:test    # 全量单测（以输出为准）
```

静态托管的入口差异：本地 `serve.mjs` 与 `GE_STATIC=1` 构建产物都是同一个入口——工作台 `/`（本地经 302 到 `/workbench/`），演示模式是同一入口加 `?mode=demo`；Pages 根目录直接是 `workbench/` 时对应 `/` 与 `/?mode=demo`。

## 6. 故障排查

- 页面空白：先确认执行过 `npm --prefix app run build`，`workbench/` 有产物。
- 地图提示未配置 / 加载失败：到页面「设置 → 高德密钥」填 JSAPI Key、安全密钥与 Web 服务 Key（只存本机 `localStorage`）；清站点数据会一并清掉这三项。`.env` 只在启用 `serve.mjs` 代理通道（`/_AMapService`、`/api/amap/*`）时才需要，静态部署不需要。
- 采集全部 `unreachable`：多为 Web 服务 Key 未填或平台不匹配（JSAPI Key 不能用于 REST）；控制台检查配额与 Referer 白名单。
- 模式切换没反应：确认地址栏是 `/workbench/`（不是旧书签 `/demo`）；`/demo` 会 301 到 `/workbench/?mode=demo`。
- 旧页 `/legacy` 已于 2026-12-09 删除，不再服务；需要旧页内容时用 `git log` 找到删除前的提交取回。
