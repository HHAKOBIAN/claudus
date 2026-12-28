import { createApp } from 'vue'
import '@fontsource-variable/inter'
import '@fontsource/jetbrains-mono/400.css'
import '@fontsource/jetbrains-mono/700.css'
import '@xterm/xterm/css/xterm.css'
import './styles.css'
import App from './App.vue'
import { loadSettings } from './settings'

void loadSettings().finally(() => createApp(App).mount('#app'))
