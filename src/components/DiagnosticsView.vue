<script setup lang="ts">
// No props: the "Діагностика" tab — what the station says about itself, raw registers, their recording and the
// connection log, for when numbers look wrong.
import { onMounted, onUnmounted, ref } from 'vue'
import { loadRaw, rawCsv, stamp } from '../devices/core/history'
import { persisted } from '../devices/core/persist'
import { formatDuration } from '../devices/core/runway'
import { useStation } from '../devices/core/stations'
import RawRegisters, { SETTINGS_NAMES, STATUS_NAMES } from './RawRegisters.vue'
import StationAbout from './StationAbout.vue'
import { locale } from '../i18n/lang'
import { tr } from '../i18n/tr'

const { id, status, settings, rejected, log } = useStation()

// What the station has recorded by itself (see saveRaw): minutes and the first of them.
const rec = ref<{ n: number; from: number } | null>(null)
async function refresh() {
  const m = id.value ? await loadRaw(id.value) : []
  rec.value = m.length ? { n: m.length, from: m[0].t } : null
}
let tick = 0
onMounted(() => {
  void refresh()
  tick = window.setInterval(refresh, 60_000)
})
onUnmounted(() => clearInterval(tick))
const named = (names: object) => Object.keys(names).length
const FROM = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })

async function download() {
  const url = URL.createObjectURL(new Blob([rawCsv(await loadRaw(id.value!))], { type: 'text/csv;charset=utf-8' }))
  Object.assign(document.createElement('a'), { href: url, download: `fossibot-registers-${id.value}-${stamp(Date.now()).slice(0, 10)}.csv` }).click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
</script>

<template>
  <div class="stack">
    <section class="card" aria-labelledby="about-h">
      <h2 id="about-h">{{ tr`Про станцію` }}</h2>
      <StationAbout :status="status" :settings="settings" />
    </section>
    <RawRegisters :status="status?.raw ?? null" :settings="settings?.raw ?? null" :rejected="rejected" />
    <section class="card rec" aria-labelledby="rec-h">
      <div>
        <h2 id="rec-h">{{ tr`Запис регістрів` }}</h2>
        <p class="note">
          {{ tr`Сайт сам записує всі регістри щохвилини, поки станцію підключено, і тримає 7 днів.` }}
          <template v-if="rec">{{ tr`Записано` }} <span class="nw">{{ formatDuration(rec.n) }}</span>{{ tr`, перший запис — ${FROM.format(rec.from)}.` }}</template>
          <template v-else>{{ tr`Поки нічого не записано.` }}</template>
        </p>
        <p v-if="persisted" class="note">{{ tr`Браузер не зітре ці записи, навіть коли на диску мало місця.` }}</p>
        <p v-else-if="persisted === false" class="note warn">
          {{ tr`Браузер може стерти записи, коли на диску мало місця, — завантажуйте CSV одразу після цікавого моменту.` }}
        </p>
        <p class="note">
          {{ tr`Описано ${named(STATUS_NAMES)} з 80 регістрів статусу і ${named(SETTINGS_NAMES)} з 80 налаштувань. Кілька днів запису в різних
          режимах — заряд, розряд,` }} <span class="nw">100 %</span>{{ tr`, ніч — покажуть, що означають інші: зокрема чи станція позначає повну
          батарею і балансування комірок.` }}
        </p>
      </div>
      <button v-if="rec" type="button" class="ghost" @click="download">{{ tr`Завантажити CSV` }}</button>
    </section>
    <section class="card">
      <h2>{{ tr`Журнал підключення` }}</h2>
      <ol v-if="log.length">
        <li v-for="(line, i) in log" :key="i">{{ line }}</li>
      </ol>
      <p v-else class="muted">{{ tr`Порожньо — записи з’являться, коли сайт підключатиметься до станції.` }}</p>
    </section>
  </div>
</template>

<style scoped>
h2 { margin-bottom: 8px; }
ol { margin: 0; padding: 0; list-style: none; font-family: ui-monospace, Consolas, monospace; font-size: 13px; color: var(--text-2); max-height: 420px; overflow: auto; }
li { padding: 2px 0; border-bottom: 1px solid var(--line); overflow-wrap: anywhere; }
p { margin: 0; font-size: 14px; }
.rec { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; }
.rec > div { flex: 1 1 320px; }
.rec .note { font-size: 13px; }
.rec .warn { color: var(--warn); }
.rec .note + .note { margin-top: 6px; }
.nw { white-space: nowrap; }
</style>
