import { createApp } from 'vue'
import { createPinia } from 'pinia'
import 'element-plus/theme-chalk/base.css'
import 'element-plus/es/components/message/style/css'
import App from './App.vue'
import router from './router'
import { initLocale } from './i18n'
import { applyEnvironment } from './map/capabilities'
import { initDebugPanels } from './debug'
import { useTaskStore } from './stores/task'
import './styles/base.css'

const app = createApp(App)
const pinia = createPinia()
app.use(pinia)
initLocale()
applyEnvironment()
initDebugPanels()
app.use(router)

useTaskStore(pinia).load()
app.mount('#app')
