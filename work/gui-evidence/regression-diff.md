# 主版本修复前后逐 ID 对比（74 例）

- 修复前：2026-12-02T17:05:49.841Z（pass 26 / fail 48 / skip 0）
- 修复后：2026-12-02T20:06:10.784Z（pass 67 / fail 0 / blocked 6 / skip 1）

## 分类统计

- 新回归：无
- 已消解：41 条（M-002、M-003、M-022、M-030、M-033、M-041、M-042、M-051、M-056、M-057、M-058、M-060、M-061、M-062、M-063、M-064、M-070、M-074、M-080、M-082、M-083、M-091、M-092、M-094、M-124、M-084、M-085、M-086、M-087、M-110、M-111、M-112、M-113、M-114、M-115、M-120、M-130、M-132、M-133、M-095、M-096）
- 仍失败：无
- 环境阻塞：6 条（M-010、M-073、M-081、M-093、M-131、M-135）
- 跳过：1 条（M-055）

## 逐条明细

| ID | 修复前 | 修复后 | 归类 | 修复前失败签名 | 修复后失败/跳过原因 | 耗时ms |
| --- | --- | --- | --- | --- | --- | --- |
| M-001 | pass | pass | 通过 |  |  | 9 |
| M-002 | fail | pass | 已消解 | console 应用警告：[main-flow] No available adapters. \| [main-flow] [.WebGL-0x279c0056e900]GL D |  | 4136 |
| M-003 | fail | pass | 已消解 | CTA 说明含诚实承诺文案 |  | 3185 |
| M-010 | fail | blocked | 环境阻塞 | 本机/file:// 加载失败 1 条（不存在的路径或代理自身 5xx，502/503/504 的上游不可达语义不计入）：401 http://localhost:8787/api | 环境缺失：gpu_adapter/amap_key_missing | 7485 |
| M-011 | pass | pass | 通过 |  |  | 16429 |
| M-012 | pass | pass | 通过 |  |  | 1505 |
| M-013 | pass | pass | 通过 |  |  | 1192 |
| M-014 | pass | pass | 通过 |  |  | 2047 |
| M-015 | pass | pass | 通过 |  |  | 575 |
| M-016 | pass | pass | 通过 |  |  | 1711 |
| M-017 | pass | pass | 通过 |  |  | 6 |
| M-018 | pass | pass | 通过 |  |  | 6 |
| M-019 | pass | pass | 通过 |  |  | 3468 |
| M-020 | pass | pass | 通过 |  |  | 2076 |
| M-021 | pass | pass | 通过 |  |  | 2967 |
| M-022 | fail | pass | 已消解 | 反问文案（期望 "请告诉我要研判哪座城市？"，实际 "请告诉我城市名称或选择精选八城之一。"） |  | 2035 |
| M-030 | fail | pass | 已消解 | 自转已暂停（按钮变“恢复自转”） |  | 15370 |
| M-031 | pass | pass | 通过 |  |  | 5110 |
| M-032 | pass | pass | 通过 |  |  | 10073 |
| M-033 | fail | pass | 已消解 | 天气诚实呈现（天气暂不可用重试…） |  | 2270 |
| M-040 | pass | pass | 通过 |  |  | 1808 |
| M-041 | fail | pass | 已消解 | 档案 toast（已载入 北京 历史风险简报）；toast 带操作按钮 |  | 9599 |
| M-042 | fail | pass | 已消解 | console 应用警告：[main-flow] No available adapters. |  | 9126 |
| M-050 | pass | pass | 通过 |  |  | 5189 |
| M-051 | fail | pass | 已消解 | locator.click: Timeout 30000ms exceeded. \| Call log: \| [2m  - waiting for locator('#geL |  | 6448 |
| M-052 | pass | pass | 通过 |  |  | 3891 |
| M-053 | pass | pass | 通过 |  |  | 11612 |
| M-054 | pass | pass | 通过 |  |  | 1538 |
| M-055 | fail | skip | 跳过 | locator.click: Timeout 30000ms exceeded. \| Call log: \| [2m  - waiting for locator('#geC | 视野内对象列表为空（卫星上游不可达或未加载）— 转手工清单 | 62325 |
| M-056 | fail | pass | 已消解 | locator.click: Timeout 30000ms exceeded. \| Call log: \| [2m  - waiting for locator('#geC |  | 4544 |
| M-057 | fail | pass | 已消解 | 坏串 toast（无）；console 应用警告：[share-restore] No available adapters. \| [share-bad] No availabl |  | 29368 |
| M-058 | fail | pass | 已消解 | data-ge 退出 on；MA 浮钮恢复可见 |  | 1531 |
| M-060 | fail | pass | 已消解 | page.click: Timeout 30000ms exceeded. \| Call log: \| [2m  - waiting for locator('#btnLan |  | 10229 |
| M-061 | fail | pass | 已消解 | locator.click: Timeout 30000ms exceeded. \| Call log: \| [2m  - waiting for locator('#reg |  | 5300 |
| M-062 | fail | pass | 已消解 | lang=zh-CN（期望 "zh-CN"，实际 "zh"） |  | 330 |
| M-063 | fail | pass | 已消解 | page.click: Timeout 30000ms exceeded. \| Call log: \| [2m  - waiting for locator('#btnLan |  | 8378 |
| M-064 | fail | pass | 已消解 | page.click: Timeout 30000ms exceeded. \| Call log: \| [2m  - waiting for locator('#btnLan |  | 3894 |
| M-070 | fail | pass | 已消解 | meta 数据模式标注（规划/汇报：本地规则模板 · 数据来源模式：冻结样例（样例采集于 2026-12-01 22:59 UTC+8）来源 ·…）；console 应用警告：[o |  | 15118 |
| M-073 | fail | blocked | 环境阻塞 | console 应用警告：[slow-upstream] No available adapters.；本机/file:// 加载失败 1 条（不存在的路径或代理自身 5xx，50 | 环境缺失：gpu_adapter/amap_key_missing | 50023 |
| M-074 | fail | pass | 已消解 | 缺币种如实降级（实际：）；降级区提供重试入口（实际：）；console 应用警告：[rates-partial] No available adapters. |  | 24959 |
| M-080 | fail | pass | 已消解 | console 应用警告：[vp-900] No available adapters. |  | 7771 |
| M-081 | fail | blocked | 环境阻塞 | MA 面板全宽 bottom sheet（宽 735 / 视口 767）；console 应用警告：[vp-767] No available adapters.；本机/file: | 环境缺失：gpu_adapter/amap_key_missing | 20675 |
| M-082 | fail | pass | 已消解 | console 应用警告：[vp-560] No available adapters. |  | 13291 |
| M-083 | fail | pass | 已消解 | console 应用警告：[vp-375] No available adapters. |  | 9356 |
| M-090 | pass | pass | 通过 |  |  | 4199 |
| M-091 | fail | pass | 已消解 | page.click: Timeout 30000ms exceeded. \| Call log: \| [2m  - waiting for locator('#maBtn' |  | 12599 |
| M-092 | fail | pass | 已消解 | #maInput aria-label（期望 "向智能体提问或下达研判任务"，实际 "向智能体提问或下达商业研判任务"） |  | 2109 |
| M-093 | fail | blocked | 环境阻塞 | Esc 后焦点在 #maBtn（期望 "maBtn"，实际 "storyCta"）；Shift+Tab 到“全球首都”入口（实际：langSelect）（期望 "entryCapi | 环境缺失：amap_key_missing | 10784 |
| M-094 | fail | pass | 已消解 | page.click: Timeout 30000ms exceeded. \| Call log: \| [2m  - waiting for locator('#maBtn' |  | 5213 |
| M-100 | pass | pass | 通过 |  |  | 370 |
| M-101 | pass | pass | 通过 |  |  | 2 |
| M-124 | fail | pass | 已消解 | console 应用警告：[main-flow] No available adapters. |  | 3487 |
| M-125 | pass | pass | 通过 |  |  | 4161 |
| M-126 | pass | pass | 通过 |  |  | 1477 |
| M-127 | pass | pass | 通过 |  |  | 1227 |
| M-084 | fail | pass | 已消解 | console 应用警告：[coarse-320] No available adapters. |  | 22111 |
| M-085 | fail | pass | 已消解 | console 应用警告：[landscape-844] No available adapters. |  | 6582 |
| M-086 | fail | pass | 已消解 | 大屏字号 clamp 提升（body 14.5px ≥ 15）；console 应用警告：[dpr2-1440] No available adapters. |  | 15413 |
| M-087 | fail | pass | 已消解 | console 应用警告：[touch-375] No available adapters. |  | 14472 |
| M-110 | fail | pass | 已消解 | 气候智能体浮钮占位正常 |  | 5616 |
| M-111 | fail | pass | 已消解 | console 应用警告：[ovf-320] No available adapters. \| [ovf-375] No available adapters. \| [ovf- |  | 13522 |
| M-112 | fail | pass | 已消解 | console 应用警告：[dark-theme] No available adapters. \| [ovf-1440] No available adapters. |  | 6992 |
| M-113 | fail | pass | 已消解 | 底色可读（实色背景 rgba(0, 0, 0, 0) 或覆盖层 none…）；console 应用警告：[glass-off] No available adapters. |  | 16879 |
| M-114 | fail | pass | 已消解 | console 应用警告：[reduced-motion] No available adapters. |  | 8325 |
| M-115 | fail | pass | 已消解 | console 应用警告：[theme-hydration] No available adapters. |  | 12667 |
| M-120 | fail | pass | 已消解 | console 应用警告：[cleanliness] No available adapters. |  | 47135 |
| M-122 | pass | pass | 通过 |  |  | 892 |
| M-130 | fail | pass | 已消解 | console 应用警告：[poised-storage] No available adapters. |  | 5028 |
| M-131 | fail | blocked | 环境阻塞 | boot 未就绪（data-boot=timeout）：页面资源加载超时，暂时无法显示地球。请确认本地 vendor/ 目录完整（缺库时执行 node work/fetch-ven | 环境缺失：gpu_adapter/amap_key_missing | 14553 |
| M-132 | fail | pass | 已消解 | console 应用警告：[double-submit] No available adapters. \| [input-edge] No available adapters. |  | 26103 |
| M-133 | fail | pass | 已消解 | console 应用警告：[resize-storm] No available adapters. |  | 37975 |
| M-095 | fail | pass | 已消解 | boot 未就绪（data-boot=timeout）：页面资源加载超时，暂时无法显示地球。请确认本地 vendor/ 目录完整（缺库时执行 node work/fetch-ven |  | 19067 |
| M-096 | fail | pass | 已消解 | boot 未就绪（data-boot=timeout）：页面资源加载超时，暂时无法显示地球。请确认本地 vendor/ 目录完整（缺库时执行 node work/fetch-ven |  | 18545 |
| M-135 | fail | blocked | 环境阻塞 | console 应用警告：[select-keyboard] No available adapters. \| [settings-overlap] No available a | 环境缺失：gpu_adapter/amap_key_missing | 11226 |