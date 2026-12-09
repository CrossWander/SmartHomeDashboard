import { createApp } from 'vue'
import App from './App.vue'
import { LINK, applySettings, readSettingsLink } from './devices/core/transfer'
import '@fontsource-variable/inter/wght.css'
import '@fontsource-variable/manrope/wght.css'
import './styles.css'

// A settings link from another device: asked, put in place, and the site opens afresh on its «Налаштування».
async function takeSettings() {
  const s = await readSettingsLink(location.hash)
  if (!s) alert('Посилання з налаштуваннями пошкоджене — нічого не змінено.')
  else if (confirm('Застосувати налаштування з іншого пристрою? Замінить сценарії, чергу, тариф, назви станцій, вигляд схеми й режим. Історія лишиться.'))
    applySettings(s)
  history.replaceState(null, '', `${location.pathname}${location.search}#site`)
  location.reload()
}

if (location.hash.startsWith(LINK)) void takeSettings()
else createApp(App).mount('#app')
