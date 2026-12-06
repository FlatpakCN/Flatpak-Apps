import { createApp } from 'vue'
import 'bootstrap/dist/css/bootstrap.min.css'
import 'bootstrap-icons/font/bootstrap-icons.css'
import './style.css'
import './flatpak-theme.css'
import App from './App.vue'
import router from './router'
import { initAppearance } from './services/config.js'

// 先恢复主题与主色，避免首屏闪烁
initAppearance()

const app = createApp(App)
app.use(router)
app.mount('#app')
