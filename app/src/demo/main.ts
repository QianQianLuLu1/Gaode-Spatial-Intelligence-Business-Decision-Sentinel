import { createApp } from 'vue'
import DemoApp from './DemoApp.vue'
import { initLocale } from '@/i18n'
import '../styles/base.css'
import './demo.css'

const app = createApp(DemoApp)
initLocale()
app.mount('#demo-app')
