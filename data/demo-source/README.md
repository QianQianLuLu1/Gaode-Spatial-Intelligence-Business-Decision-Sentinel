# 演示数据源（data/demo-source）

`app/public/demo/` 的唯一构建输入。`work/extract-demo-data.mjs` 从这里生成运行时资产，**不再回读 `legacy/index-2026-12-05.html` 或仓库根的其他页面**。

## 文件

| 文件 | 内容 | 来源 |
|---|---|---|
| `geo.json` | 旧页 `#data-geo` 的 176 个世界要素（含 China，坐标已按边界整改版本导出） | 2026-12-05 旧页一次性导出 |
| `cities.json` | 旧页 `#data-cities` 的 8 座重点城市 | 同上 |
| `cities-en.json` | 8 城与展览文案的英文覆盖层（原 `work/demo-i18n.json`） | P4 中英双语 |

## 契约

- `geo.json` 必须是 FeatureCollection；要素数 ≥170、含 `name === "China"`；每条 geometry 的外环至少 4 个有限坐标点。
- `cities.json` 必须含 8 城；`lat` ∈ [-90, 90]、`lon` ∈ [-180, 180]。
- `cities-en.json` 必须覆盖全部 8 城，缺一条即构建失败。
- 生成物 `world.geojson` ≤900 KB。
- 只删属性、不改坐标；`properties` 仅保留 `name / iso`。

## 重新生成

```powershell
npm run demo:data        # 写 app/public/demo/{world.geojson,cities.json}
npm run check:demo-data  # 只比对，不写盘；漂移即非 0
```

需要从另一个目录验证时：

```powershell
node work/extract-demo-data.mjs --source=data/demo-source
```

`--source` 为空、目录不存在或参数未知都会直接报错退出 1，不会静默回退到 `legacy/`。

## 回滚

数据源与生成物在同一提交内；回滚时用 `git log -- data/demo-source` 找到引入提交，再 `git checkout <commit> -- data/demo-source app/public/demo work/extract-demo-data.mjs`（当前仓库未打 tag，回滚锚点以提交为准）。旧页仍保留在 `legacy/index-2026-12-05.html`，但不参与本数据源构建。
