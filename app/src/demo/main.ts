import { createApp } from 'vue'
import DemoApp from './DemoApp.vue'
import { initLocale } from '@/i18n'
import { applyEnvironment } from '@/map/capabilities'
import { initDebugPanels } from '@/debug'
import '../styles/base.css'
import './demo.css'

const app = createApp(DemoApp)
initLocale()
applyEnvironment()
initDebugPanels()
app.mount('#demo-app')
