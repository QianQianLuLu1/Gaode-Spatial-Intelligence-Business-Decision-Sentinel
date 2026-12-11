/**
 * 离线单文件包判定。
 *
 * 离线包只装演示模式（工作台依赖 /api/*，不在包内），所以 file:// 下切到工作台只会白屏。
 * 顶栏形态不因此变化：模式切换控件照常渲染，只是整体禁用（见 TopBar.vue），
 * 抽成纯函数是为了能直接单测：jsdom 的 location 不可重定义，
 * 真实 file:// 行为由 work/check-offline-demo.mjs 在浏览器里验。
 */
export function isOfflineProtocol(protocol: string | undefined): boolean {
  return protocol === 'file:'
}
