# work/legacy — 旧页历史脚本（只读归档）

这里的脚本服务于 2026-12-05 旧页 `legacy/index-2026-12-05.html`（193 首都 / 34 板块 / Cesium / 3D 商业视图 / 6 语 / 九步智能体）。它们**不属于当前产品链路**（`/` 工作模式 + `/demo` 演示模式 + 演示离线包），日常门禁不跑；仅在回滚对照或复盘 12-05 证据时使用。

迁移日期：2026-12-06（P5-C）。迁移只改 `ROOT` 深度与相对依赖路径，不改脚本逻辑；`offline-preview/`、`data/samples/`、`work/ui-audit-*` 等输出位置保持在仓库根。

## 脚本与现行入口

| 脚本 | 原用途 | 现行命令 | 说明 |
|---|---|---|---|
| `build-standalone.mjs` | 把旧页打成单文件离线预览 | `npm run legacy:build:preview` | 产物 `offline-preview/…-离线预览.html`；旧主交付，已由 `work/build-offline.mjs` 取代 |
| `check-offline.mjs` | 旧离线预览 154 项断言 | `npm run legacy:check:offline` | 只校验旧预览，不校验新演示离线包 |
| `check-html.mjs` | 旧页脚本语法 + AGENTS/命令文档路径不变量 | `npm run legacy:check:html` | 旧页 969 标签检查 |
| `gui-audit.mjs` | 旧页 20 会话 / B1–B10 浏览器审计 | `npm run legacy:check:gui` | 需 `work/.gui-tools` 的 Playwright |
| `gui-check.mjs` | 旧页黑盒截图审计 | `npm run legacy:check:gui:blackbox` | 需 `work/gui` 依赖 |
| `sec-scenarios.mjs` | 旧页安全场景 | 直接 `node work/legacy/sec-scenarios.mjs` | 输出仍写 `work/` |
| `motion-scenarios.mjs` | 旧页动效场景 | 直接运行 | 输出仍写 `work/` |
| `orbit-scenarios.mjs` | 旧页轨道/相机场景 | 直接运行 | 输出仍写 `work/` |
| `build-sample-data.mjs` | 旧页气候样例回放 | `npm run legacy:sample:data` | 写 `data/samples/` |
| `build-amap-samples.mjs` | 旧页高德样例回放 | 直接运行 | 写 `data/samples/` |
| `build-demo-samples.mjs` | 旧页演示样例 | 直接运行 | 写 `data/samples/` |
| `locales-core.mjs` | 旧页 6 语键表核心 | 被下列脚本 import | 当前产品用 `app/src/i18n` |
| `check-locales.mjs` | 旧页 6 语完整性 | `npm run legacy:locales:check` | 当前 `validate` 不再调用 |
| `build-locales.mjs` | 生成旧页 `src/locales/resources.generated.js` | `npm run legacy:locales:build` | 旧页资源 |
| `i18n.test.mjs` | 旧页 i18n 单测 | `npm run legacy:check:i18n` | 当前双语测试在 `app` |
| `fix-china-boundary.mjs` | 旧页中国边界整改 | 直接 `--check` / 写入 | 数据源已固化整改结果，见 `data/demo-source/README.md` |
| `check-links.mjs` | 旧页外链可访问性 | `npm run legacy:check:links` | 需网络，可能因上游变化失败 |
| `verify-driving-emergency.mjs` | Driving 应急线实测 | `npm run legacy:check:driving` | 只喂本机 Key 跑一次旧页 JSAPI 驾车线；产出目录以脚本 `--out` 参数为准。仓库不再保留该证据目录（验收记录不入库），当前工作台的驾车线走 REST `direction/driving` |

## 边界

- 这些脚本**不进入** `validate`、`pack`、CI 主门禁。
- 当前链路只跑 `node work/check-build.mjs` 与 `node work/extract-demo-data.mjs --check`。
- 旧命令 `build:preview`、`check:offline`、`locales:*`、`check:i18n`、`sample:data` 保留为弃用别名，等价于对应 `legacy:*`；新文档只写 `legacy:*`。
- 回滚：用 `git log -- work package.json` 找到 2026-12-06 的迁移提交后 `git checkout <commit> -- work package.json` 恢复迁移前布局；当前仓库未打 tag，回滚锚点以提交记录为准。
- 不删除 `legacy/index-2026-12-05.html` 与旧离线包；回滚窗口未关闭。
