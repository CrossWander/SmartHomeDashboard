<script setup lang="ts">
// "Настінний екран": an old phone or tablet on the wall shows from across the room whether there is power,
// the charge and how long it lasts. The screen stays on, and while the page is open the scenarios keep working.
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { homeOverview, stationCard, stationLabels, useStationInputs } from '../devices/core/overview'
import { clock, dayClock, headline, runwayOf } from '../devices/core/runway'
import { useStation } from '../devices/core/stations'
import { keepScreenOn, type Awake } from '../devices/core/wakeLock'
import ConnectionBar from './ConnectionBar.vue'

const { state, status, settings } = useStation()
const inputs = useStationInputs()
const list = computed(() => inputs.value.map((x) => x.input))
const input = computed(() => list.value[0]) // the time and the schedule are the same for every station
const home = computed(() => homeOverview(list.value))
const banner = computed(() => home.value.banner)
// Several stations: a column each — its own charge and its own time, since each has its own load.
const many = computed(() => list.value.length > 1)
const columns = computed(() => {
  const names = stationLabels(list.value)
  return list.value.map((i, k) => ({ name: names[k], note: stationCard(i).note, soc: i.status ? Math.round(i.status.soc) : null, live: i.state === 'connected' }))
})
const live = computed(() => (state.value === 'connected' ? status.value : null))
const big = computed(() => live.value && headline(runwayOf(live.value, input.value.now), input.value.now, settings.value?.chargeLimit))
const soc = computed(() => (live.value ? Math.round(live.value.soc) : 0))

// The clock of its own, every 10 s: the overview's time moves every 30 s, too slow for a clock on the wall.
const now = ref(Date.now())
let tick = 0
const DATE = new Intl.DateTimeFormat('uk-UA', { weekday: 'long', day: 'numeric', month: 'long' })

const awake = ref<Awake>('off')
let screen: ReturnType<typeof keepScreenOn> | undefined
onMounted(() => {
  tick = window.setInterval(() => (now.value = Date.now()), 10_000)
  screen = keepScreenOn((a) => (awake.value = a))
})
onUnmounted(() => {
  clearInterval(tick)
  screen?.stop()
  if (document.fullscreenElement) void document.exitFullscreen()
})

// Full screen hides the browser's bars; iPhone has no full screen for a page.
const canFull = typeof document.documentElement.requestFullscreen === 'function'
const full = ref(false)
const onFull = () => (full.value = !!document.fullscreenElement)
onMounted(() => document.addEventListener('fullscreenchange', onFull))
onUnmounted(() => document.removeEventListener('fullscreenchange', onFull))
const goFull = () => void document.documentElement.requestFullscreen().catch(() => {})
</script>

<template>
  <!-- A tap anywhere asks for the screen lock again: some browsers grant it only after one. -->
  <div class="wall" :class="banner.tone" @click="awake === 'off' && screen?.retry()">
    <header>
      <div class="time">
        {{ clock(new Date(now)) }}
        <span>{{ DATE.format(now) }}</span>
      </div>
      <div class="tools">
        <button v-if="canFull && !full" type="button" class="ghost" @click="goFull">На весь екран</button>
        <a class="secondary" href="#">Вийти</a>
      </div>
    </header>

    <ConnectionBar v-if="state !== 'connected'" />

    <main>
      <h1>{{ banner.title }}</h1>
      <template v-if="many">
        <div class="cols">
          <div v-for="c in columns" :key="c.name" :class="{ faded: !c.live }">
            <div class="k">{{ c.name }}</div>
            <div class="v">{{ c.soc === null ? '—' : `${c.soc} %` }}</div>
            <div class="meter" :class="{ low: (c.soc ?? 0) <= 20 }"><i :style="{ width: `${c.soc ?? 0}%` }"></i></div>
            <div class="when">{{ c.note }}</div>
          </div>
        </div>
        <p v-if="home.stats" class="flow">
          Віддають {{ home.stats.useW }} W · отримують {{ home.stats.inW }} W
          <template v-if="banner.tone === 'off' && input.returnAt"> · світло за графіком ~{{ dayClock(input.returnAt, input.now) }}</template>
        </p>
      </template>
      <template v-else-if="live">
        <div class="nums">
          <div>
            <div class="k">Заряд</div>
            <div class="v">{{ soc }} %</div>
            <div class="meter" :class="{ low: soc <= 20 }"><i :style="{ width: `${soc}%` }"></i></div>
          </div>
          <div v-if="big">
            <div class="k">{{ big.label }}</div>
            <div class="v eta">{{ big.value }}</div>
          </div>
        </div>
        <p class="flow">
          Віддає {{ live.outTotal }} W · отримує {{ live.inTotal }} W
          <template v-if="banner.tone === 'off' && input.returnAt"> · світло за графіком ~{{ dayClock(input.returnAt, input.now) }}</template>
        </p>
      </template>
      <p v-else class="flow">{{ banner.text }}</p>
    </main>

    <footer class="note">
      {{
        awake === 'on'
          ? 'Екран не гасне, і сценарії працюють, поки ця сторінка відкрита.'
          : `${awake === 'off' ? 'Торкніться екрана, щоб він не гас.' : 'Цей браузер не тримає екран увімкненим — вимкніть автоблокування в налаштуваннях пристрою.'} Сценарії працюють, поки сторінка відкрита.`
      }}
    </footer>
  </div>
</template>

<style scoped>
.wall {
  position: fixed;
  inset: 0;
  z-index: 10;
  overflow: auto;
  display: flex;
  flex-direction: column;
  gap: clamp(16px, 4vmin, 40px);
  padding: clamp(16px, 4vmin, 48px);
  background: var(--bg);
}
header { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 12px; }
.time { font: 700 clamp(32px, 8vmin, 80px) / 1 var(--display); }
.time span { display: block; margin-top: 8px; font: 500 clamp(14px, 2.4vmin, 22px) 'Inter Variable', sans-serif; color: var(--muted); }
.tools { display: flex; gap: 8px; }
main { flex: 1; display: flex; flex-direction: column; justify-content: center; gap: clamp(20px, 5vmin, 48px); }
h1 { font-size: clamp(28px, 6.5vmin, 64px); font-weight: 800; line-height: 1.15; letter-spacing: -0.01em; }
.on h1 { color: var(--ok); }
.off h1 { color: var(--warn); }
.nums { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr)); gap: clamp(20px, 5vmin, 56px); }
.k { font-size: clamp(15px, 2.8vmin, 26px); color: var(--muted); }
.v { margin-top: 4px; font: 800 clamp(72px, 18vmin, 200px) / 1 var(--display); letter-spacing: -0.02em; }
.v.eta { font-size: clamp(52px, 13vmin, 150px); }
.meter { height: clamp(10px, 1.8vmin, 20px); margin-top: clamp(10px, 2vmin, 20px); border-radius: 99px; background: var(--raised); overflow: hidden; }
.meter i { display: block; height: 100%; background: var(--ok); }
.meter.low i { background: var(--err); }
.cols { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr)); gap: clamp(20px, 5vmin, 56px); }
.cols .v { font-size: clamp(56px, 12vmin, 140px); }
.cols .faded { opacity: 0.55; }
.when { margin-top: clamp(8px, 1.6vmin, 16px); font-size: clamp(18px, 3.6vmin, 36px); font-weight: 600; color: var(--text-2); }
.flow { margin: 0; font-size: clamp(16px, 3vmin, 30px); color: var(--text-2); line-height: 1.4; }
footer { font-size: 13px; }
</style>
