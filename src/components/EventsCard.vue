<script setup lang="ts">
// Reads the minute history and the settings from useStation(). show 'dots': a dot of its tone before each event.
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { stationEvents, type EventTone } from '../devices/core/events'
import { clock } from '../devices/core/runway'
import { useStation } from '../devices/core/stations'
import { day } from './OutagesCard.vue'
import { tr } from '../i18n/tr'

defineProps<{ show?: string }>()
const { history, settings } = useStation()

const now = ref(Date.now())
let tick = 0
onMounted(() => (tick = window.setInterval(() => (now.value = Date.now()), 60_000)))
onUnmounted(() => clearInterval(tick))

const SHOWN = 8
const MAX = 100 // opened list: the newest hundred is a week of a normal grid
const open = ref(false)
// Plain numbers: the settings frame every minute is a new object, the limits rarely change.
const dischargeLimit = computed(() => settings.value?.dischargeLimit)
const chargeLimit = computed(() => settings.value?.chargeLimit)
const all = computed(() =>
  stationEvents(history.value, now.value, { dischargeLimit: dischargeLimit.value, chargeLimit: chargeLimit.value }),
)
// A number and its unit stay on one line ("4 год 30 хв").
const UNIT = new RegExp(`(\\d) (?=${tr`год|хв`}|%)`, 'g')
const glue = (s: string) => s.replace(UNIT, '$1\u00a0')

// Grouped by day: the time column is always HH:MM, the day is a heading where it changes.
const groups = computed(() => {
  const out: { day: string; today: boolean; rows: { key: string; time: string; text: string; tone: EventTone }[] }[] = []
  const midnight = new Date(now.value).setHours(0, 0, 0, 0)
  for (const e of all.value.slice(0, open.value ? MAX : SHOWN)) {
    const d = day(e.t, now.value)
    if (out.at(-1)?.day !== d) out.push({ day: d, today: e.t >= midnight, rows: [] })
    out.at(-1)!.rows.push({ key: `${e.t}${e.text}`, time: clock(new Date(e.t)), text: glue(e.text), tone: e.tone })
  }
  return out
})
</script>

<template>
  <section class="card events" :class="{ dots: show === 'dots' }" aria-labelledby="events-h">
    <h2 id="events-h">{{ tr`Події` }}</h2>
    <div v-if="groups.length" class="list" :class="{ open }" :tabindex="open ? 0 : undefined" :role="open ? 'region' : undefined" :aria-label="open ? tr`Усі події` : undefined">
      <template v-for="g in groups" :key="g.day">
        <h3 v-if="!g.today || groups.length > 1">{{ g.day[0].toUpperCase() + g.day.slice(1) }}</h3>
        <ol>
          <li v-for="r in g.rows" :key="r.key"><span class="when">{{ r.time }}</span><i v-if="show === 'dots'" :class="['dot', r.tone]" aria-hidden="true"></i><span>{{ r.text }}</span></li>
        </ol>
      </template>
    </div>
    <p v-else class="muted">{{ tr`Подій ще немає — вони з’являться, коли зміниться заряд або мережа.` }}</p>
    <button v-if="all.length > SHOWN" type="button" class="more" :aria-expanded="open" @click="open = !open">
      {{ open ? tr`Згорнути` : tr`Усі події · ${Math.min(all.length, MAX)}` }}
    </button>
  </section>
</template>

<style scoped>
.events { padding: 18px 20px; }
h2 { margin-bottom: 8px; }
h3 { margin: 10px 0 2px; font-size: 12px; font-weight: 700; color: var(--text-2); text-transform: uppercase; letter-spacing: 0.06em; }
h3:first-child { margin-top: 0; }
.list.open { max-height: 60vh; overflow-y: auto; }
ol { margin: 0; padding: 0; list-style: none; font-size: 14px; }
li { display: flex; gap: 12px; padding: 6px 0; }
.when { flex: none; width: 44px; color: var(--muted); }
/* The words say it, the dot and the colour only help to find it. */
.dots li { align-items: center; padding: 8px 0; }
.dots li + li { border-top: 1px solid var(--line); }
.dots .when { width: 40px; font-size: 13px; }
.dot { flex: none; width: 9px; height: 9px; border-radius: 50%; background: var(--ok-fill); }
.dot.off, .dot.low { background: var(--warn-fill); }
.dot.empty { background: var(--err-fill); }
.dot.gap { background: none; border: 1.5px solid var(--muted); }
.dot.low + span { color: var(--warn); }
.dot.empty + span { color: var(--err); }
.dot.full + span { color: var(--ok); }
p { margin: 0; font-size: 14px; }
.more { margin-top: 8px; min-height: 44px; padding: 0; background: transparent; color: var(--info); font-weight: 600; }
</style>
