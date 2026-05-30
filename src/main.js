import { createApp } from 'vue'
import 'mdui/mdui.css'
import 'mdui'
import './style.css'
import App from './App.vue'
import router from './router'
import { setTheme as mduiSetTheme, setColorScheme as mduiSetColorScheme } from 'mdui'
import config from './services/config.js'

const app = createApp(App)
app.use(router)
app.mount('#app')

// 恢复主题设置
mduiSetTheme(config.theme)
mduiSetColorScheme(config.colorScheme)
