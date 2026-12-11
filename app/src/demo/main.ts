import { createApp } from 'vue'
import DemoApp from './DemoApp.vue'
import { initLocale } from '@/i18n'
import { applyEnvironment } from '@/map/capabilities'
import { initDebugPanels } from '@/debug'
import { initTelemetry, telemetryErrorHandler } from '@/telemetry'
import { installViewMachine } from '@/composables/viewMachine'
import '../styles/base.css'
import './demo.css'

const app = createApp(DemoApp)
initLocale()
applyEnvironment()
initDebugPanels()
initTelemetry()
/* 与工作台同一份机器：演示模式的 Esc / 后退也走它。 */
installViewMachine()
app.config.errorHandler = telemetryErrorHandler
app.mount('#demo-app')
