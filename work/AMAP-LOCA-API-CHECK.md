# LOCA 2.0 官方 API 核对（P1-0 阻塞项结论）

> 用途：给 P1-3「L3 LOCA 图层与证据可视化」提供**已核实**的类名、构造参数、数据格式与生命周期，
> 并记录本仓库现有实现与官方 2.0 的差异。每条结论均附官方出处；未核实项单列，不写死类名。
>
> 核对时间：2026-12-08。官方手册可达（此前“正文抓取受限”的判断已作废）。

## 一、官方出处

| 出处 | 内容 | 最后更新 | 可达性 |
|---|---|---|---|
| <https://lbs.amap.com/api/loca-v2/intro> | 概述、版本关系、快速开始（Loader 加载 `Loca:{version:'2.0.0'}`、`new Loca.Container({map})`） | 2023-03-30 | 全文可读 |
| <https://lbs.amap.com/api/loca-v2/api> | 参考手册：Container / 光源 / ViewControl / GeoJSONSource / Layer / PointLayer / LineLayer / PolygonLayer / PrismLayer / HeatMapLayer / IconLayer / LabelsLayer / Legend 等 | 2023-03-28 | 全文可读（分页抓取 14 081 tokens） |
| <https://lbs.amap.com/demo/loca-v2/demos/cat-heatmap/hz-house-order> | 热力示例：`HeatMapLayer` + `GeoJSONSource` + `setSource(geo, {...})` + `loca.add()` | — | 可读 |
| <https://lbs.amap.com/demo/loca-v2/demos/cat-point/earthquake> | 点图层示例：`PointLayer({zIndex, blend})` + `setSource` + `setStyle` + `addAnimate` | — | 可读 |
| <https://lbs.amap.com/demo/loca-v2/demos/cat-scatter/china-traffic-event> | 动画图层示例：`ScatterLayer` + `setSource(geo, {unit,size,texture,borderWidth})` | — | 可读 |

## 二、版本与运行环境（已核实）

1. **Loca 2.0 只适用于 JS API 2.0**；JS API 1.4.x 只能用 Loca 1.3.x，两个大版本互不兼容（intro「版本更新」）。
2. **地图必须是 `viewMode:'3D'`**，否则图层失去高度信息（intro 快速开始第 3 步注释）。
3. 加载方式：官方 Loader 传 `Loca:{version:'2.0.0'}`，加载完成后 `window.Loca` 可用；本仓库 `app/src/map/loader.ts` 即此通道。
4. 实测确认（本机 Edge + JS API 2.0）：`window.Loca` 为 `2.0.0`，`Container`/`HeatMapLayer`/`PointLayer`/`LineLayer`/`PolygonLayer`/`PrismLayer`/`GeoJSONSource` 均为 `function`。
5. 官方手册**未声明需要独立 WebGL 上下文**：`new Loca.Container({map})` 复用地图实例的渲染上下文；销毁顺序为「先 `loca.destroy()`，再 `map.destroy()`」（参考手册 `Loca.Container#destroy`）。

## 三、本轮所需的已核实类与参数

### 容器与数据源

| 类 | 构造 | 关键参数 | 关键方法 |
|---|---|---|---|
| `Loca.Container` | `new Loca.Container(opts: LocaOptions)` | `opts.map`（`AMap` 实例，**必填**） | `add(layer)` / `remove(layer)` / `clear()` / `getControlContainer()` / `addLight()` / `destroy()`；`loca.animate.start()/pause()/stop()`；`loca.viewControl` |
| `Loca.GeoJSONSource` | `new Loca.GeoJSONSource(opts)` | `opts.data`（GeoJSON 对象）或 `opts.url`（GeoJSON 地址），二者择一 | `destroy()` |

数据类型：**只支持标准 GeoJSON**（intro「简介」：2.0 数据源已标准化，仅支持 GeoJSON）；点/线/面可同源共存，图层自动取所需类型。

### 图层（均为 `new Loca.XxxLayer(opts: LayerOptions)`）

| 类 | LayerOptions 关键字段 | 样式（`setStyle`）关键字段 | 本轮用途 |
|---|---|---|---|
| `PointLayer` | `zIndex`(默认 120)、`visible`、`zooms`(默认 [2,20])、`opacity`、`blend`(`normal`/`lighter`) | `radius`、`color`、`unit`(`px`/`meter`)、`borderWidth`、`borderColor`、`blurWidth`（负数不模糊） | 竞品/同类 POI 点位 |
| `HeatMapLayer` | `zIndex`、`opacity`、`visible`、`depth`(默认 true)、`zooms` | `radius`、`value`、`gradient`（对象映射）、`opacity`(`[min,max]`)、`height`、`heightBezier`、`min`/`max`、`unit`(`px`/`meter`)、`difference` | 竞品密度（**点位密度，非客流**） |
| `LineLayer` | `loca`(可选)、`zIndex`、`opacity`、`visible`、`zooms` | `color`、`lineWidth`、`borderColor`、`borderWidth`、`dash`、`altitude` | 步行路径（`maps_direction_walking`） |
| `PolygonLayer` | `loca`、`zIndex`、`opacity`、`visible`、`zooms`、`cullface`、`acceptLight`、`shininess`、`hasSide`、`hasBottom`、`depth`、`blockHide` | `topColor`、`sideTopColor`、`sideBottomColor`、`bottomColor`、`altitude`、`height`、`texture`、`label` | 商圈范围 |
| `PrismLayer` | `loca`、`zIndex`、`visible`、`zooms`、`opacity`、`cullface`、`acceptLight`、`shininess`、`hasSide`、`depth` | `radius`、`unit`、`sideNumber`、`rotation`、`altitude`、`height`、`topColor`、`sideTopColor`、`sideBottomColor`、`label` | 候选评分高度对比（仅 `pitch ≥ 45°` 有意义） |
| `IconLayer` / `LabelsLayer` / `ScatterLayer` | 同上 `LayerOptions` | `icon`/`iconSize`/`rotation`、`text`、`size`/`texture` | 本轮不启用（备选） |

### 图层通用生命周期（`Loca.Layer` 基类）

```
const geo = new Loca.GeoJSONSource({ data: featureCollection })   // 1. 数据源
const layer = new Loca.PointLayer({ zIndex: 10, visible: true })   // 2. 图层（不传 loca）
layer.setSource(geo)                                              // 3. 绑定数据源
layer.setStyle({ radius: 8, color: '#2a9d8f', unit: 'px' })        // 4. 样式
loca.add(layer)                                                   // 5. 挂到地图
layer.show(300) / layer.hide(300)                                  // 6. 显隐（可带毫秒淡入淡出）
layer.destroy()                                                    // 7. 销毁释放
```

要点（均出自参考手册 `Loca.Layer` 与各图层小节）：

- `setStyle` 是**全量覆盖**：缺省的字段会被重置为默认值，改样式必须一次给全。
- `setSource(source)` 官方签名只收数据源；**官方示例把样式作为第二参数直接传入**（`heatmap.setSource(geo, { radius: 20, ... })`），两种写法都在官方文档体系内，本仓库统一采用「`setSource(geo)` + `setStyle({...})`」，便于样式按图层状态切换。
- `queryFeature([x, y])`：按地图像素点拾取渲染要素，空则 `undefined` —— 这是图层点击拾取的唯一官方入口（配合 `map.on('click', e => layer.queryFeature([e.pixel.x, e.pixel.y]))`）。
- 动画：`addAnimate({ key, value, duration, easing, ... })`，支持的 key 因图层而异（热力支持 `radius`/`height`，面支持 `height`/`altitude`，点支持 `radius`）。
- `zoom` 超出 `zooms` 范围图层不渲染；`depth:true` 时 `zIndex` 可能失效。

## 四、本仓库现状 vs 官方 2.0（差异结论）

`app/src/map/heat.ts` 当前使用的是 **Loca 1.3 形态**，与官方 2.0 不符，这正是 `loca` 槽长期 `API_MISMATCH` 的根因：

| 现状代码 | 官方 2.0 | 结论 |
|---|---|---|
| `new Loca.Container({ map })` | 一致 | ✅ 唯一正确的一步 |
| `new Loca.HeatMapLayer({ zIndex, opacity, visible })` | 一致（LayerOptions 无 `loca` 也可） | ✅ |
| `layer.setOptions({ style: {...} })` | `setStyle({...})` | ❌ 2.0 无 `setOptions` |
| `layer.setData(points, { type:'json', lnglat:'lnglat' })` | `setSource(new Loca.GeoJSONSource({ data }))` | ❌ 2.0 无 `setData`，只收 GeoJSON |
| `layer.setVisible(v)` | `show()` / `hide()`（或构造参数 `visible`） | ❌ 2.0 无 `setVisible` |
| `gradient` 用 `color: {0.2:…}` | 字段名是 `gradient`，`setStyle` 内 | ❌ 字段名不符 |

处置：**本 WI 只产出核对结论，不改图层实现**（P1-0 步骤 1-2 范围）。P1-3 按本表迁移 `heat.ts` 到 2.0 形态，并把 `loca` 槽从 `API_MISMATCH` 迁到 `realtime`；在迁移前 `loca` 保持 `unreachable`，`?ma_debug` 如实显示原因码。

## 五、未核实 / 不写死

- 事件回调名称：官方手册未列出图层级自定义事件，`queryFeature` 是唯一已核实的拾取入口；不写 `layer.on('click')` 之类未核实 API。
- `Loca.PulseLineLayer` / `Loca.LaserLayer` 等动画礼花图层：仅见类名，未逐一核对参数，本轮不使用。
- 多实例共存（同一 map 建两个 `Loca.Container`）：官方未声明，禁止在本仓库这样做；单页单容器。

## 六、P1-0 通过判定

- 本轮所需类别（点 / 线 / 面 / 热力 / 柱状）均有已核实名称与参数 —— ✅ 满足「通过标准」。
- 最小可用示例可直接由第三节生命周期改写 —— ✅。
- 因此 P1-3、P2-1 的 S-1 门控解除；但仍须遵守「先迁移 heat.ts、再新增图层」的顺序，且每步实测拾取与 `unreachable` 分支。
