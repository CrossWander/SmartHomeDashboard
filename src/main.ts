import { createApp } from 'vue'
import App from './App.vue'
import { startCloud } from './devices/core/cloud/cloud'
import { loadFirebase } from './devices/core/cloud/config'
import { watchNewBuild } from './devices/core/newBuild'
import { keepData } from './devices/core/persist'
import { useStations } from './devices/core/stations'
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
else {
  void keepData() // the recordings and the week of history must not go when the disk fills up
  createApp(App).mount('#app')
  watchNewBuild(() => location.reload())
  // The account, after the page is up: a device that never signed in does not even fetch the Firebase code.
  void startCloud(loadFirebase, {
    recording: () => useStations().list.value.some((s) => s.state.value === 'connected'),
    reload: () => location.reload(),
  })
}
