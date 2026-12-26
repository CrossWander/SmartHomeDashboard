<script lang="ts">
import type { Settings, Status } from '../devices/fossibot/protocol'
import { num, tr } from '../i18n/tr'

type Row = { name: string; reg: string; value: string; on?: boolean; key?: boolean }
export type Group = { title: string; settings: boolean; rows: Row[] }

const trim = (v: number) => num(Math.round(v * 10) / 10)
const yesNo = (b: boolean) => (b ? tr`увімкнено` : tr`вимкнено`)
const LIGHT = { off: tr`вимкнено`, on: tr`увімкнено`, sos: 'SOS', flash: tr`мигання` } as const

/** Every value the station reports, by group; `key` rows are the short list on the overview. */
export function metricGroups(s: Status | null, st: Settings | null): Group[] {
  const v = (f: (x: Status) => string) => (s ? f(s) : '—')
  const n = (f: (x: Settings) => string) => (st ? f(st) : '—')
  const extra = (i: 0 | 1) =>
    v((x) => {
      const e = x.extra[i]
      return e === null ? tr`не підключена` : `${trim(e)} %`
    })
  const bit = (name: string, b: number, key: keyof Status['outputs']): Row => ({
    name,
    reg: tr`41 · біт ${b}`,
    key: true,
    ...(s ? { value: s.outputs[key] ? tr`увімк.` : tr`вимк.`, on: s.outputs[key] } : { value: '—' }),
  })

  return [
    {
      title: tr`Батарея`,
      settings: false,
      rows: [
        { name: tr`Заряд`, reg: '56', key: true, value: v((x) => `${trim(x.soc)} %`) },
        // The station's own readings, as received; the pages show them smoothed over 3 minutes (eta.ts).
        { name: tr`Залишок часу`, reg: '59', key: true, value: v((x) => tr`${x.raw[59]} хв`) },
        { name: tr`До повного заряду`, reg: '58', key: true, value: v((x) => tr`${x.raw[58]} хв`) },
        { name: tr`Дод. батарея 1`, reg: '53', key: true, value: extra(0) },
        { name: tr`Дод. батарея 2`, reg: '55', value: extra(1) },
      ],
    },
    {
      title: tr`Вхід`,
      settings: false,
      rows: [
        { name: tr`AC (мережа)`, reg: '3', key: true, value: v((x) => `${x.acIn} W`) },
        { name: tr`DC (сонце, авто)`, reg: '4', key: true, value: v((x) => `${x.dcIn} W`) },
        { name: tr`Разом`, reg: '6', value: v((x) => `${x.inTotal} W`) },
        { name: tr`Напруга мережі`, reg: '21', key: true, value: v((x) => `${num(x.gridV, 1)} V`) },
        { name: tr`Частота мережі`, reg: '22', key: true, value: v((x) => `${num(x.gridHz, 2)} Hz`) },
      ],
    },
    {
      title: tr`Вихід`,
      settings: false,
      rows: [
        { name: tr`Разом`, reg: '39', key: true, value: v((x) => `${x.outTotal} W`) },
        { name: tr`AC напруга`, reg: '18', key: true, value: v((x) => `${num(x.acOutV, 1)} V`) },
        { name: tr`AC частота`, reg: '19', key: true, value: v((x) => `${num(x.acOutHz, 1)} Hz`) },
      ],
    },
    {
      title: tr`Порти`,
      settings: false,
      rows: [
        ...[0, 1].map((i) => ({ name: `USB-A${i + 1}`, reg: String(30 + i), value: v((x) => `${trim(x.usbA[i])} W`) })),
        ...[0, 1, 2, 3].map((i) => ({ name: `USB-C${i + 1}`, reg: String(34 + i), value: v((x) => `${trim(x.usbC[i])} W`) })),
        bit(tr`Розетки AC`, 11, 'ac'),
        bit('USB', 9, 'usb'),
        bit(tr`Вихід 12 V`, 10, 'dc'),
        bit(tr`Лампа`, 12, 'light'),
      ],
    },
    {
      title: tr`Налаштування`,
      settings: true,
      rows: [
        { name: tr`Межа заряду`, reg: tr`н. 67`, value: n((x) => `${trim(x.chargeLimit)} %`) },
        { name: tr`Поріг розряду`, reg: tr`н. 66`, value: n((x) => `${trim(x.dischargeLimit)} %`) },
        { name: tr`Заряд від мережі`, reg: tr`н. 13`, value: n((x) => tr`${x.acChargeW} W (рівень ${x.acChargeLevel})`) },
        { name: tr`Тихий заряд`, reg: tr`н. 57`, value: n((x) => yesNo(x.silentCharge)) },
        { name: tr`Звук кнопок`, reg: tr`н. 56`, value: n((x) => yesNo(x.keySound)) },
        { name: tr`Лампа`, reg: tr`н. 27`, value: n((x) => LIGHT[x.lightMode]) },
      ],
    },
  ]
}

export const count = (gs: Group[]) => gs.reduce((a, g) => a + g.rows.length, 0)
</script>

<script setup lang="ts">
// No props but `compact`: reads status, settings and lastUpdate from useStation().
// compact: the short list for the overview, as in the mockup ("Показники · 14 з 29"); the full one is its own tab.
// Register numbers are positions in the 80-register status block; "н." marks the settings block.
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useStation } from '../devices/core/stations'

const props = defineProps<{ compact?: boolean }>()
const { status, settings, lastUpdate } = useStation()

const now = ref(Date.now())
let tick = 0
onMounted(() => (tick = window.setInterval(() => (now.value = Date.now()), 1000)))
onUnmounted(() => clearInterval(tick))

// lastUpdate moves on either frame; settings are read only once a minute, so they keep their own time.
const settingsAt = ref(settings.value ? lastUpdate.value : null)
watch(settings, () => (settingsAt.value = Date.now()))

const ago = (t: number | null) => {
  if (t === null) return '—'
  const s = Math.max(0, Math.round((now.value - t) / 1000))
  return s < 60 ? tr`${s} с` : tr`${Math.floor(s / 60)} хв`
}

const everything = computed(() => metricGroups(status.value, settings.value))
const groups = computed(() =>
  props.compact
    ? everything.value.map((g) => ({ ...g, rows: g.rows.filter((r) => r.key) })).filter((g) => g.rows.length)
    : everything.value,
)

const query = ref('')
const shown = computed(() => {
  const q = query.value.trim().toLowerCase()
  if (!q) return groups.value
  // A search looks through all rows, not only the short list.
  return everything.value
    .map((g) => ({ ...g, rows: g.rows.filter((r) => `${r.name} ${r.reg}`.toLowerCase().includes(q)) }))
    .filter((g) => g.rows.length)
})
</script>

<template>
  <section class="card metrics" aria-labelledby="metrics-h">
    <div class="head">
      <h2 id="metrics-h">{{ compact ? tr`Показники` : tr`Усі показники` }} · {{ query.trim() || compact ? tr`${count(shown)} з ${count(everything)}` : count(everything) }}</h2>
      <label class="filter">
        <span>{{ tr`Фільтр` }}</span>
        <input v-model="query" type="search" :placeholder="tr`назва або регістр`" />
      </label>
    </div>
    <div class="scroll" tabindex="0" role="region" :aria-label="tr`Таблиця показників`">
      <table>
        <thead>
          <tr><th>{{ tr`Показник` }}</th><th class="num">{{ tr`Значення` }}</th><th>{{ tr`Регістр` }}</th><th class="num upd">{{ tr`Оновлено` }}</th></tr>
        </thead>
        <tbody v-for="(g, i) in shown" :key="i">
          <tr class="group"><td colspan="4">{{ g.title }}</td></tr>
          <tr v-for="(r, k) in g.rows" :key="k">
            <td>{{ r.name }}</td>
            <td class="num val" :class="{ on: r.on === true, off: r.on === false }">{{ r.value }}</td>
            <td class="reg">{{ r.reg }}</td>
            <td class="num muted upd">{{ ago(g.settings ? settingsAt : lastUpdate) }}</td>
          </tr>
        </tbody>
        <tbody v-if="!shown.length">
          <tr><td colspan="4" class="muted">{{ tr`Нічого не знайдено.` }}</td></tr>
        </tbody>
      </table>
    </div>
  </section>
</template>

<style scoped>
.metrics { padding: 0; overflow: hidden; }
.head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; padding: 18px 20px 10px; }
.head h2 { font-size: 18px; }
.filter { display: flex; align-items: center; gap: 8px; font-size: 13px; color: var(--muted); }
.filter input { min-height: 38px; width: 200px; max-width: 100%; padding: 0 12px; border-radius: 8px; border: 1px solid var(--line-2); background: var(--bg); color: var(--text); font: inherit; font-size: 13px; }
.scroll { overflow-x: auto; }
table { width: 100%; border-collapse: collapse; font-size: 14px; }
th { padding: 10px 12px; text-align: left; font-size: 12px; font-weight: 600; color: var(--muted); text-transform: uppercase; letter-spacing: 0.05em; border-bottom: 1px solid var(--line); }
td { padding: 8px 12px; }
th:first-child, td:first-child { padding-left: 20px; }
th:last-child, td:last-child { padding-right: 20px; }
th.num, td.num { text-align: right; }
.val { font-weight: 600; }
.val.on { color: var(--ok); }
.val.off { color: var(--muted); font-weight: 400; }
/* On a phone the age column goes, so the rest fits without sideways scrolling. */
@media (max-width: 600px) { .upd { display: none; } th, td { padding-left: 8px; padding-right: 8px; } }
/* Below 360 px 8 px is still 3 px too wide for the card (the first column keeps its 20 px, under the heading). */
@media (max-width: 359px) { th, td { padding-left: 6px; padding-right: 6px; } }
.reg { font-family: ui-monospace, Consolas, monospace; font-size: 12px; color: var(--muted); white-space: nowrap; }
@media (max-width: 359px) { .reg:lang(ru) { white-space: normal; } } /* its words are longer */
.group td { padding-top: 14px; padding-bottom: 6px; font-size: 12px; font-weight: 700; color: var(--text-2); text-transform: uppercase; letter-spacing: 0.06em; }
tbody:first-of-type .group td { padding-top: 12px; }
tbody:last-child tr:last-child td { padding-bottom: 14px; }
</style>
