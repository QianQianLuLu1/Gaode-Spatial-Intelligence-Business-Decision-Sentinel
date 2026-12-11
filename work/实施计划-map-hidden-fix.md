# 高德工作台：NaN 渲染报错 + 8 个失败会话 + 触屏俯仰覆盖 修复计划

项目根：`D:\项目\12月项目\高德\纤璐-城市气候风险哨兵`
执行环境：Windows / PowerShell（本地真机，按需确认模式）
计划文件留存：本文件；批准后另存一份到 `work/实施计划-map-hidden-fix.md`

---

## 0. 约束与口径（先声明，避免越界）

1. **不回滚、不 stash**：工作树中 `WorkbenchView.vue` 等文件的既有未提交改动原样保留。开工第一步先记录
   `git status --porcelain` 与 `git diff --stat`，只做定点 `Edit`，绝不用 `Write` 覆盖整文件。
2. **`WorkbenchView.vue` 改动上限**：
   - 样式：只允许在既有 `@media (max-width: 1000px)` 块（当前 1040–1084 行）内追加，其他 CSS 不动；
   - 脚本：仅允许 1 处最小改动——面包屑首段改用现成的 `cityLabel(city, locale)`（第 242 行 + import 行）。
     理由：英文界面的 `长沙›` 只可能从这里产生，`CITY_LABEL` 是纯中文常量，没有其它不改本文件的修法。
     若你要求脚本区也完全冻结，则该条无法修复，需要你另行确认取舍。
3. 其余文件按“最小必要改动”处理，不重构、不格式化、不动无关代码。

---

## 1. 现状与根因

### 1.1 两条 NaN 报错（问题 1 + 问题 2 的报告页）

现有证据（`work/ui-audit-app-2026-12-06/summary.json`）：

| 会话 | 报错 |
| --- | --- |
| `zh-workbench-report-1440` / `zh-workbench-report-390` | `Uncaught Error: Invalid Object: LngLat(NaN, NaN)` |
| 隐藏地图面板探针（每视口 1 条） | `Uncaught Error: Invalid Object: Pixel(NaN, NaN)` |

根因链（读代码确认，非猜测）：

1. 报告面板用 `v-show` 把 `.work-grid` 设为 `display:none`，地图容器变成 **0×0**（这是设计要求：GC-6「隐藏不卸载」）。
2. `app/src/map/map.ts:33` 的 `ResizeObserver(() => map.resize())` 在 0×0 时仍调用 `map.resize()`；
   AMap 在 0 尺寸下重算视口 → 投影出 `NaN`，构造 `LngLat(NaN, NaN)` 抛错。
3. Loca 容器（`app/src/map/loca-evidence.ts`）的 `animate` 循环持续按 `map.getSize()` 投影，
   0 尺寸 → `Pixel(NaN, NaN)` 抛错。
4. `MapPanel.vue` 的相机事件回包（`captureView` → `readView` → `map.getCenter()`）在 0 尺寸下同样可能抛 `LngLat` 错。

结论：**必须在 0×0 期间停掉“重算尺寸 + Loca 渲染”，恢复可见后再 resize + resume**，而不是卸载地图。

### 1.2 8 个失败会话（问题 2）

| 会话 | 失败原因 |
| --- | --- |
| `zh-workbench-report-1440/390` | 同 1.1 的 `LngLat(NaN, NaN)` |
| `en-task-list-390`、`en-task-form-390`、`en-workbench-task-390` | 全局 `StatusBar` 归因硬编码中文：`© 高德地图(AutoNavi) · 审图号待核实` |
| `en-workbench-task-1440` | 证据抽屉面包屑首段 `CITY_LABEL` 中文 `长沙` + 同一归因 |
| `en-workbench-report-1440/390` | 报告 chip 优先显示中文 POI 名（`五一广场坐标`、`芙蓉广场地铁站`、`长沙IFS国金中心`）+ 归因（页脚与状态条各一处） |

已核实的相关事实：

- `app/src/map/compliance.ts` 的 `attributionLine()` 只有中文，被 `StatusBar.vue`、`MapPanel.vue`、`ReportView.vue` 三处**在 setup 期一次性求值**，切语言也不会更新。
- `app/src/domain/site/labels.ts:20` 已有 `cityLabel(id, locale)`，但 `WorkbenchView.vue:242` 用的是 `CITY_LABEL`。
- `app/src/domain/site/report.ts:49` 的 `chipsOf()` 直接取 `pois[0].name`；`Evidence` 本身有 `labelEn`，报告段正文已按 `pick()` 本地化，**只有 chip 漏了**。
- 项目既有口径（`settings.note`）写明“第三方专有名词保留源语言”，因此英文 chip 不翻译 POI 名，改为回落到英文证据标签（不带中文）。

### 1.3 触屏手势俯仰无自动化覆盖（问题 3）

- 现有可自动化的入口有三条：镜头按钮（`applyCameraMode` / `applyCameraPreset`）、键盘激活同一按钮、地图画布双指手势（AMap 原生 pitch）。
- 工作树中没有任何 `.mjs` 探针覆盖俯仰；需要新建一支探针把三条路径都锁住。
- 关键可观测点：`?ge_debug` 下 `window.__GE.map`（`MapPanel.vue:445` 暴露）、`__GE.events()` 中的 `sentinel.camera.enter/exit`、`.view-evidence` 文本。

---

## 2. 依赖与启动说明

| 项 | 说明 |
| --- | --- |
| Node | ≥ 20.19（`app/package.json` engines） |
| 构建 | `npm --prefix app run build`（`vue-tsc --noEmit && vite build`，产物写入 `workbench/`） |
| 单元测试 | `npm --prefix app run test`（vitest + jsdom，已有 `node_modules`） |
| 服务 | `node serve.mjs` → `http://127.0.0.1:8787`；审计入口 `/workbench/` |
| 浏览器 | `C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`（现有审计脚本硬编码，新探针复用） |
| 依赖包 | `playwright-core`（根）、`vitest/@vue/test-utils`（app）均已在 `node_modules`，无需新增依赖 |
| 密钥 | 复用仓库 `.env`；脚本/日志一律不打印任何 Key，仅断言“地图 ready” |

---

## 3. 子任务（文件 / 输入输出 / 改动 / 验收）

> 所有路径均为完整路径；未列出的文件不改。

### T1 `app/src/map/map.ts` —— 关掉 0×0 时的自动 resize
- 输入：`container: HTMLElement`
- 输出：`MapHandle`（签名不变）
- 改动：
  1. `new AMap.Map(..., { resizeEnable: false })`：尺寸监控交给本项目统一收口，避免高德在 0×0 自行重算；
  2. `ResizeObserver` 回调先判 `container.clientWidth <= 0 || container.clientHeight <= 0`，为 0 直接 return，不调 `map.resize()`。
- 验收：容器 0×0 期间不触发 `map.resize()`；可见后由 T4 显式 `resize()`。

### T2 `app/src/map/runtime.ts` —— `resumeMap()` 的 0 尺寸保护
- 输入：无；输出：`void`
- 改动：`resumeMap()` 调 `handle.resize()` 前，读取 `handle.map.getContainer?.()`，宽或高为 0 时跳过 resize（只置 `paused=false`）。
- 验收：地图隐藏时关闭弹窗不会触发 resize；可见时行为不变。

### T3 `app/src/map/loca-evidence.ts` —— 控制器增加暂停/恢复
- 输入：无；输出：`LocaEvidenceController` 新增 `pause(): void` / `resume(): void`
- 改动：
  1. 内部 `paused` 标志；`pause()` 调 `container.animate?.pause?.()`，`resume()` 调 `container.animate?.start?.()`，均 try/catch；
  2. `update()` 在 `paused` 时只更新内部统计、不写图层（避免 0 尺寸时换源触发投影）；
  3. `destroy()` 时复位 `paused`。
- 验收：`fakeLoca`（无 `animate`）下 pause/resume 不抛错；可见态 update 行为与现状一致。

### T4 `app/src/components/MapPanel.vue` —— 尺寸守门（核心修复）
- 输入：`props.candidates/selectedId/verdicts/...`
- 输出：原有 emits 不变
- 改动：
  1. 新增 `hostSize` + `ResizeObserver`（jsdom 下 `typeof ResizeObserver === 'undefined'` 时跳过）；
  2. `setup()` 前置：非 offline/noConfig 且容器 0×0 时**不建图**，等首次可见再由观察器触发；
  3. 0×0 时：`loca?.pause()`、跳过 `redraw()` 的 `renderOverlays`/`syncLoca`、`captureView()` 直接 return；
  4. 恢复可见：`handle.resize()` → `loca?.resume()` → `redraw()`；
  5. `applyPitch/applyCameraMode/applyCameraPreset` 增加 0 尺寸与 `suspended` 守卫；
  6. 归因改为 `computed(() => attributionLine(locale.value))`。
- 验收：0×0 期间无 pageerror；恢复后镜头/图层与隐藏前一致，地图实例不重建（`__GE.mapInstances()` 不增长）。

### T5 `app/src/map/compliance.ts` —— 归因按语言输出
- 输入：`locale?: 'zh' | 'en'`（默认 `'zh'`，保持既有调用与测试口径）
- 输出：`approvalLabel(locale)` / `attributionLine(locale)` / `withAttribution(body, locale?)`
- 改动：新增 `AMAP_ATTRIBUTION_EN = '© Amap(AutoNavi)'`、`MAP_APPROVAL_LABEL_EN = 'Map approval code pending'`；`'en'` 返回英文，其余一律回落中文；`AMAP_ATTRIBUTION` 常量保持不变。
- 验收：`attributionLine()`（无参）仍等于原中文字符串；`attributionLine('en')` 不含任何 CJK。

### T6 `app/src/components/StatusBar.vue`、`app/src/views/ReportView.vue`
- 改动：`const attribution/compliance = attributionLine()` → `computed(() => attributionLine(locale.value))`；`useLocale()` 补解构 `locale`。
- 验收：切换语言后归因即时变化；报告页脚与状态条口径一致。

### T7 `app/src/views/WorkbenchView.vue` —— 仅面包屑城市
- 改动（1 行 + import）：`const crumbs = [cityLabel(task.value?.city ?? 'changsha', locale.value)]`。
- 不改：`PoiSearchPanel :city="CITY_LABEL[task.city]"`（检索接口需要中文城市名）；≤1000px 媒体块保持现状不动。
- 验收：英文面包屑为 `Changsha › ...`；中文不变。

### T8 报告 chip 本地化
- `app/src/domain/site/types.ts`：`ReportChip` 增加 `labelEn?: string`。
- `app/src/domain/site/report.ts`：`chipsOf(evidence, locale, max = 8)`
  - `label: pick(item.label, item.labelEn, locale)`；
  - `labelEn` 原样带出；
  - **仅 `locale !== 'en'` 时**带 `poi`（第三方专有名词不机翻，英文界面回落到英文证据标签）；
  - 两处调用点补 `locale`。
- `app/src/views/ReportView.vue`：chip 显示保持 `chip.poi ?? chip.label`（英文下无 `poi`，自动走英文标签）。
- 验收：`buildReport(..., 'en')` 的所有 chip 文本不含 CJK；`'zh'` 行为与现状完全一致（现有 `report.spec.ts` 用例不改也能过）。

### T9 单元测试补充
- `app/src/__tests__/compliance.spec.ts`：新增 en 归因断言（无 CJK、含 `AutoNavi`）。
- `app/src/__tests__/report.spec.ts`：新增 `build(task, 'en')` 的 chips 无 CJK 且 `poi` 缺省。
- `app/src/__tests__/map-panel.spec.ts`：新增“容器 0×0 时不建图/不抛错”的用例（注入最小 ResizeObserver stub）。
- 验收：`npm --prefix app run test` 全绿。

### T10 新增两支自动化探针
1. `work/gui-audit-map-hidden.mjs`
   - 入参：`GE_BASE`（默认 `http://127.0.0.1:8787`）、`--viewports=1440,1000,768,390`、`--out=<path>`
   - 流程：进入 `/workbench/?ge_debug=1#/workbench/demo-changsha-001` → 等 `#globe-status` 不适用，等 `.map-panel .status-chip[data-status="ready"]` 与 `window.__GE.map` → 记录基线错误 →
     场景 A：`.map-panel` 内联 `display:none`（0×0）并等 2000ms；场景 B：点“报告”打开报告面板（`.work-grid` 变 0×0）并等 2000ms；场景 C：恢复可见并等 1500ms
   - 输出：`{ at, viewports: { [w]: { baseline, hiddenPanel, reportPanel, restored } }, total }`，非 0 退出码 1
   - 验收：修复前每视口固定 1 条（`Pixel(NaN, NaN)`），修复后全部 0；两次结果写入 `work/gui-evidence/loca-hidden-before.json` / `-after.json` 并断言 `before.total !== after.total`。
2. `work/gui-audit-pitch.mjs`
   - 入参：`GE_BASE`、`--viewports=1440,390`
   - 三条路径（每条开始先 `__GE.map.setPitch(0)` 并等到 0）：
     a. 按钮：展开“3D 研判”→“3D 斜视”，断言 `getPitch()≈45`；
     b. 键盘：聚焦同一按钮，`Enter` 激活，断言同上；再 `2D 平视` 断言回到 0；
     c. 触屏：`hasTouch: true` 上下文，用 CDP `Input.dispatchTouchEvent` 在 `.map-canvas` 上做双指纵向拖拽（两指同向移动 120px，分 10 步），断言 `getPitch()` 变化 ≥5°，且 `__GE.events()` 新增 `sentinel.camera.enter`（`detail.pitch > 0`）。
   - 输出：逐路径 PASS/FAIL + JSON；任一失败退出码 1
   - 若实测 AMap 原生手势在 headless 不触发：在 `MapPanel.vue` 增加**最小双指纵向手势处理器**（touchstart/move/end，纵向位移换算 `setPitch`，节流 1 帧，边界 0–83），复用 `applyPitch` 的 settle 逻辑，再跑同一探针。

---

## 4. 错误处理规范

1. 0×0 判定统一为 `clientWidth <= 0 || clientHeight <= 0`，只跳过“尺寸相关”动作，不吞掉可见态异常。
2. 所有 `ResizeObserver` / `Loca.animate` / `map.resize()` 调用包 try/catch；失败只 `recordGeEvent('map-suspend', {...})`，不向用户抛错。
3. `loca.pause()/resume()` 在无 `animate`（旧版本/测试替身）时是空操作。
4. locale 只接受 `'zh' | 'en'`，其它值按 `'zh'` 处理，避免出现空归因。
5. 探针：等待超时 30s；页面 `pageerror` 收集用 `String(err)` + `err.stack` 首行，便于定位来源。

## 5. 参数校验规则

| 参数 | 规则 |
| --- | --- |
| `GE_BASE` | 必须是 `http://` 或 `https://` 开头；非法直接报错退出 |
| `--viewports` | 逗号分隔正整数，范围 320–2560，最多 6 个；非法回落默认值 |
| `--out` | 相对路径按项目根解析；父目录不存在则创建 |
| locale | 只接受 `zh`/`en`；其它回落 `zh` |
| 报告 chip | `evidenceId` 必须存在；`labelEn` 为空串时回落 `label` |

## 6. 测试用例（三类场景）

**正常**
1. 1440 视口、地图可见：按钮 / 键盘 / 双指手势三条路径都能改变 pitch 并写入视角证据。
2. 英文界面：任务列表、新建任务、工作台、报告四个页面 `body.innerText` 无 CJK。
3. 报告 chip 英文显示证据标签，中文仍优先显示 POI 名。

**边界**
4. 390 / 768 / 1000 / 1440 四档视口下，地图面板 0×0 → 恢复，错误数均为 0。
5. 报告面板开→关→再开，地图实例数不增长，恢复后 pitch/zoom 与隐藏前一致。
6. 语言在运行中切换，归因与面包屑即时更新（无需刷新）。

**异常**
7. 无 JSAPI 配置 / 离线：不建图、不抛 NaN，仍显示坐标列表与本地化归因。
8. Loca 不可用：`pause/resume` 空操作，图层开关如实置灰。
9. 地图加载失败：`status=error`，页面无未捕获异常。

## 7. 分步验证（每步自验，通过后推进）

| 步骤 | 命令 | 期望 |
| --- | --- | --- |
| 0 基线记录 | `git status --porcelain` / `git diff --stat` | 记录脏文件清单，后续只 Edit 这些文件 |
| 1 基线构建 | `npm --prefix app run build` | 成功 |
| 2 基线服务 | `node serve.mjs`（后台） | `/api/health` 200 |
| 3 基线探针 | `node work/gui-audit-map-hidden.mjs --out=work/gui-evidence/loca-hidden-before.json` | 每视口 1 条 `Pixel(NaN, NaN)` |
| 4 基线审计 | `node work/gui-audit-app.mjs` | 12/20 通过，8 个失败与会话清单一致 |
| 5 基线俯仰 | `node work/gui-audit-pitch.mjs` | 按钮/键盘通过，触屏路径缺失（记录缺口） |
| 6 实施 T1–T9 | — | 每完成一个文件立即 `npm --prefix app run typecheck` |
| 7 单元测试 | `npm --prefix app run test` | 全绿 |
| 8 重建 | `npm --prefix app run build` | 成功 |
| 9 修复后探针 | 同步骤 3，输出 `-after.json` | 所有视口 0 条；`before.total !== after.total` |
| 10 修复后审计 | `node work/gui-audit-app.mjs` | 20/20，退出码 0 |
| 11 修复后俯仰 | `node work/gui-audit-pitch.mjs` | 3 路径 × 2 视口全部 PASS |
| 12 回归 | `npm run validate` | 全绿（check-build / doc-index / controls / view-machine） |

## 8. 风险与回滚

| 风险 | 处置 |
| --- | --- |
| `resizeEnable:false` 导致窗口尺寸变化时地图不自适应 | 由 T4 的容器 `ResizeObserver` 显式 `map.resize()` 覆盖；探针含 390↔1440 恢复用例 |
| Loca `animate` 在个别版本无 `pause()` | 可选链 + try/catch；退化为“停止 update/换源”，仍不产生 NaN |
| 报告深链直接以 0×0 打开，地图延后创建 | 属预期：不可见就不建图；关闭报告后观察器自动补建 |
| `WorkbenchView.vue` 一行脚本改动触碰约束 | 已在 §0 声明；若被拒绝则该会话无法通过，需重新确认 |
| AMap 原生双指手势在 headless 不触发 | 按 T10 备注补最小手势处理器，探针同时覆盖真实触摸事件 |
| 构建产物 `workbench/` 变更 | 属正常构建输出，不视为源码改动；不提交、不回滚 |

---

## 9. 交付物

- 修复后的源码（上列文件）+ 通过记录
- `work/gui-audit-map-hidden.mjs`、`work/gui-audit-pitch.mjs`
- `work/gui-evidence/loca-hidden-before.json` / `loca-hidden-after.json`、`pitch-after.json`
- 最终回复逐条说明：问题 1/2/3 的处理结果与验证命令、通过数量
