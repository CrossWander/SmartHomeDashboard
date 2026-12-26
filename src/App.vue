<script setup lang="ts">
import { computed, nextTick, ref, watch, type Component } from 'vue'
import DevicePage, { DETAIL_ONLY, DEVICE_TABS, type Tab } from './components/DevicePage.vue'
import DevicesSection from './components/DevicesSection.vue'
import EnergyView from './components/EnergyView.vue'
import HomeBar, { NAV } from './components/HomeBar.vue'
import HomeView from './components/HomeView.vue'
import SiteSettingsView from './components/SiteSettingsView.vue'
import StationCheck from './components/StationCheck.vue'
import WallView from './components/WallView.vue'
import LookPanel from './skins/LookPanel.vue'
import HalcyonBar from './skins/halcyon/HalcyonBar.vue'
import { look, type SkinId } from './skins/look'
import { stopEditing } from './blocks/editing'
import type { Screen } from './blocks/layout'
import { asking } from './devices/core/station'
import { useStations } from './devices/core/stations'
import { LINK } from './devices/core/transfer'
import { watchTitle } from './devices/core/tabTitle'
import { tr } from './i18n/tr'

// The top bar is each skin's own; the pages under it are the same.
const BARS: Record<SkinId, Component> = { classic: HomeBar, halcyon: HalcyonBar }

type Mode = 'simple' | 'detail'
const mode = ref<Mode>(localStorage.getItem('smd-mode') === 'detail' ? 'detail' : 'simple')
watch(mode, (m) => localStorage.setItem('smd-mode', m))

// Pages, as in the mockups: the home overview with its sections, the site's settings with the scenarios, the station's page.
type HomePage = 'home' | 'energy' | 'devices' | 'rooms' | 'site'
type Route = { page: HomePage } | { page: 'device'; tab: Tab } | { page: 'wall' }
const SECTIONS = ['energy', 'devices', 'rooms', 'site'] as const

// The page lives in the URL hash: a reload or a bookmark opens it again, and the back button
// steps between pages. The old station hashes (#history and the like) still open the station.
function parse(hash: string): Route {
  const h = hash.slice(1) // the app's hashes are plain ASCII: nothing to decode (a malformed %-escape would throw)
  if ((DEVICE_TABS as readonly string[]).includes(h)) {
    const tab = h as Tab
    // The simple mode has no detail-only tabs: their place is the station's overview.
    return { page: 'device', tab: mode.value === 'simple' && DETAIL_ONLY.includes(tab) ? 'station' : tab }
  }
  if ((SECTIONS as readonly string[]).includes(h)) return { page: h as (typeof SECTIONS)[number] }
  if (h === 'scenarios') return { page: 'site' } // the scenarios are on the site's «Налаштування» now
  if (h === 'wall') return { page: 'wall' }
  return { page: 'home' }
}
const hashOf = (r: Route) => (r.page === 'device' ? `#${r.tab}` : r.page === 'home' ? '' : `#${r.page}`)

const route = ref<Route>(parse(location.hash))
// The URL always names what is on screen, also after a fallback, so a reload opens what is shown.
const syncHash = () => {
  const h = hashOf(route.value)
  if (location.hash !== h) history.replaceState(null, '', h || location.pathname + location.search)
}
watch(route, syncHash, { immediate: true })
// A settings link pasted into an open tab: it is taken on loading (main.ts), not lost to the home page.
window.addEventListener('hashchange', () => (location.hash.startsWith(LINK) ? location.reload() : (route.value = parse(location.hash))))
watch(mode, () => (route.value = parse(hashOf(route.value))))
// Another page, level of detail or skin leaves edit mode: the draft was for the screen that was shown.
watch([route, mode, () => look.value.skin], () => stopEditing(false))
// The screen the pencil in the bar changes: Огляд, or the station tab once it has a reading to draw its blocks.
const editable = computed<Screen | null>(() =>
  route.value.page === 'home' ? 'home' : route.value.page === 'device' && route.value.tab === 'station' && useStations().current.value.status.value ? (mode.value === 'simple' ? 'station' : 'stationDetail') : null,
)
// The pages whose content starts at an h2: their name as a heading for screen readers (home and a station have one).
const TITLES: Partial<Record<string, string>> = { energy: tr`Енергія`, devices: tr`Пристрої`, site: tr`Налаштування`, rooms: tr`Кімнати` }
// Another page starts at its top, and so do the keyboard and the screen reader: on its first heading,
// not on the page's body, where the next Tab would start from the very beginning.
watch(
  () => route.value.page,
  () => {
    window.scrollTo(0, 0)
    void nextTick(() => {
      const h = document.querySelector<HTMLElement>('.page h1, .page h2')
      if (!h) return
      h.tabIndex = -1
      h.focus({ preventScroll: true })
    })
  },
)

// The station's page leads back to the page it was opened from; opened by a link or on reload, to the devices.
const from = ref<HomePage>('devices')
watch(route, (r, was) => {
  if (r.page === 'device' && was?.page !== 'device') from.value = was && was.page !== 'wall' ? was.page : 'devices'
})
const back = computed(() => NAV.find((n) => n.id === from.value)!)

// Another station shown: every page is drawn anew for it (they read the station once, when they start).
const { current, currentKey } = useStations()
// The tab title and the installed app's badge follow the station shown.
watchTitle(() => current.value)

// Device tabs switch in place (no history entry each), as before.
const deviceTab = computed({
  get: () => (route.value.page === 'device' ? route.value.tab : 'station'),
  set: (tab: Tab) => (route.value = { page: 'device', tab }),
})
</script>

<template>
  <div :key="currentKey" class="page" :class="[`on-${route.page}`, { detail: mode === 'detail' }]">
    <WallView v-if="route.page === 'wall'" />
    <template v-else>
      <component :is="BARS[look.skin]" v-model:mode="mode" :page="route.page" :editable="editable" />
      <!-- The page's own content: a landmark of its own, the header above it is the site's. -->
      <main class="content">
      <h1 v-if="TITLES[route.page]" class="sr-only">{{ TITLES[route.page] }}</h1>
      <DevicePage v-if="route.page === 'device'" v-model:mode="mode" v-model:tab="deviceTab" :back="back" />
      <HomeView v-else-if="route.page === 'home'" :mode="mode" />
      <SiteSettingsView v-else-if="route.page === 'site'" :mode="mode" />
      <DevicesSection v-else-if="route.page === 'devices'" :mode="mode" />
      <EnergyView v-else-if="route.page === 'energy'" />
      <!-- No mockup content yet without Home Assistant: the section says what will be here. -->
      <section v-else class="card soon" aria-labelledby="soon-h">
        <h2 id="soon-h">{{ tr`Кімнати` }}</h2>
        <p>
          {{ tr`Тут пристрої будуть згруповані за кімнатами, коли підключите Home Assistant. Поки що пристрої — це станції,
          вони в розділі` }} <a href="#devices">{{ tr`«Пристрої»` }}</a>.
        </p>
      </section>
      </main>
      <!-- After the content: its heading must not be the first on the page. Not in a bar: another skin has another bar. -->
      <LookPanel />
    </template>
    <StationCheck v-if="asking" :q="asking" />
  </div>
</template>

<style scoped>
/* Gaps of the mockups: home sections 24, device 20, detailed device 18. */
.page { display: flex; flex-direction: column; gap: 24px; }
.page.on-device { gap: 20px; }
.page.on-device.detail { gap: 18px; }
.content { display: flex; flex-direction: column; gap: inherit; } /* lays out as if its children were the page's */
.soon { display: flex; flex-direction: column; gap: 10px; max-width: 760px; }
.soon p { margin: 0; color: var(--text-2); }
</style>
