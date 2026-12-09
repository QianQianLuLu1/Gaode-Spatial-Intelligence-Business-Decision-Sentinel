import { defineComponent, h, onActivated, onBeforeUnmount, onDeactivated } from 'vue'
import demoCss from './demo.css?inline'
import DemoApp from './DemoApp.vue'

/**
 * 演示模式的懒加载包装：组件本体按需加载，样式只在演示模式存活期间注入。
 *
 * demo.css 里有 .mark / .note / .subtitle / .eyebrow 等全局类名，与工作台组件的
 * scoped 类名会互相命中；统一入口不能静态导入它，否则切回工作台后视觉会被污染。
 */
const STYLE_ID = 'ge-demo-mode-css'

function applyCss(): void {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return
  const style = document.createElement('style')
  style.id = STYLE_ID
  style.textContent = demoCss
  document.head.appendChild(style)
}

function dropCss(): void {
  if (typeof document === 'undefined') return
  document.getElementById(STYLE_ID)?.remove()
}

export default defineComponent({
  name: 'DemoMode',
  setup() {
    /* setup 阶段注入：早于首次渲染，演示模式首帧不会无样式闪烁。 */
    applyCss()
    onActivated(applyCss)
    onDeactivated(dropCss)
    onBeforeUnmount(dropCss)
    return () => h(DemoApp)
  },
})
