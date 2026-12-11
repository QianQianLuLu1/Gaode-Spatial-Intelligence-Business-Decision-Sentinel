import { createApp } from 'vue'
import { createPinia } from 'pinia'
import 'element-plus/theme-chalk/base.css'
import 'element-plus/es/components/message/style/css'
import App from './App.vue'
import router from './router'
import { initLocale } from './i18n'
import { applyEnvironment } from './map/capabilities'
import { initDebugPanels } from './debug'
import { initTelemetry, telemetryErrorHandler } from './telemetry'
import { installViewMachine } from './composables/viewMachine'
import { useTaskStore } from './stores/task'
import './styles/base.css'

const app = createApp(App)
const pinia = createPinia()
app.use(pinia)
initLocale()
applyEnvironment()
initDebugPanels()
initTelemetry()
/* 全应用只有这一个 window Esc / popstate 监听；视图侧不得再装第二个。 */
installViewMachine()
/* 埋点只记错误名与来源，不记错误正文：正文可能含上游响应片段。 */
app.config.errorHandler = telemetryErrorHandler
app.use(router)

useTaskStore(pinia).load()
app.mount('#app')
