import { lang } from './i18n/lang' // first: the language is picked before anything else runs
import { createApp } from 'vue'
import App from './App.vue'
import { editing } from './blocks/editing'
import { startCloud } from './devices/core/cloud/cloud'
import { loadFirebase } from './devices/core/cloud/config'
import { watchNewBuild } from './devices/core/newBuild'
import { keepData } from './devices/core/persist'
import { useStations } from './devices/core/stations'
import { LINK, applySettings, readSettingsLink, settingsQuestion } from './devices/core/transfer'
import '@fontsource-variable/inter/wght.css'
import '@fontsource-variable/manrope/wght.css'
import './styles.css'
import './skins/halcyon/halcyon.css'
import './skins/halcyon/station.css'
import './skins/halcyon/wall.css'
import './components/theme'
import { tr } from './i18n/tr'

document.documentElement.lang = lang

// The blocks of a page being edited: nothing reloads the page till it is done.
async function free() {
  const wait = editing.value !== null
  while (editing.value !== null) await new Promise((r) => setTimeout(r, 1000))
  return wait
}

// A settings link from another device: asked, put in place, and the site opens afresh on its «Налаштування».
async function takeSettings() {
  const s = await readSettingsLink(location.hash)
  if (!s) alert(tr`Посилання з налаштуваннями пошкоджене — нічого не змінено.`)
  else if (confirm(settingsQuestion(s, (k) => localStorage.getItem(k))))
    applySettings(s)
  history.replaceState(null, '', `${location.pathname}${location.search}#site`)
  location.reload()
}

// A reload keeps its place on the page. The browser sees to it only until the page is loaded, and a page that waits for its
// dictionary is drawn after that.
const SCROLL = 'smd-scroll'
const reloaded = (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.type === 'reload'
addEventListener('pagehide', () => sessionStorage.setItem(SCROLL, String(scrollY)))

if (location.hash.startsWith(LINK)) void takeSettings()
else {
  void keepData() // the recordings and the week of history must not go when the disk fills up
  createApp(App).mount('#app')
  if (reloaded && lang !== 'uk') scrollTo(0, Number(sessionStorage.getItem(SCROLL)))
  watchNewBuild(() => void free().then(() => location.reload()))
  // The account, after the page is up: a device that never signed in does not even fetch the Firebase code.
  void startCloud(loadFirebase, {
    recording: () => useStations().list.value.some((s) => s.state.value === 'connected'),
    reload: () => location.reload(),
    free,
  })
}
