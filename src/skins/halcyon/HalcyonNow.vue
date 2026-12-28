<script setup lang="ts">
// «Зараз» as the hero of «Огляд»: is there power, the next outage and what it needs, the room as it is lit now, and the
// charge, the use and the sun of all the stations.
import { computed } from 'vue'
import { cap, nextNeed, seenNote } from '../../components/scheduleCompact'
import { useHouseForecast } from '../../components/useHouseForecast'
import { cloud } from '../../devices/core/cloud/cloud'
import { homeOverview, stationCard, useNow, useStationInputs } from '../../devices/core/overview'
import { clock, runwayOf } from '../../devices/core/runway'
import { useStation } from '../../devices/core/stations'
import HalcyonIcon from './HalcyonIcon.vue'
import Room from './Room.vue'
import { dayPart, fedBy, type Mood } from './scene'
import { locale } from '../../i18n/lang'
import { num, tr } from '../../i18n/tr'

const props = defineProps<{ mode: 'simple' | 'detail' }>()
const { id } = useStation()
const inputs = useStationInputs()
const home = computed(() => homeOverview(inputs.value.map((x) => x.input)))
// «Світла немає 2 год — дім працює від станції»: the first half is the headline, the second begins the text.
const say = computed(() => {
  const { head, rest, text } = home.value.banner
  return { head, text: rest ? `${cap(rest)}. ${text}` : text }
})

const { batteries, f } = useHouseForecast(() => inputs.value.map((x) => x.st))
const next = computed(() => nextNeed(f.value))

const now = useNow(15_000)
const DATE = new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long' })
const date = computed(() => `${cap(DATE.format(now.value))} · ${clock(new Date(now.value))}`)

const room = computed(() => {
  const { banner, stats } = home.value
  const part = dayPart(now.value)
  if (banner.tone === 'none' || !stats) return { power: null, part, mood: inputs.value.every(({ input }) => input.blank) ? null : ('asleep' as const), fed: fedBy([]) }
  const live = inputs.value.filter(({ st, input }) => input.state === 'connected' && st.status.value)
  const mood: Mood = live.some(({ input }) => ['warn', 'err'].includes(stationCard(input).tone)) ? 'worried' : live.some(({ input }) => runwayOf(input.status!, input.now).kind === 'charging') ? 'happy' : 'calm'
  return { power: banner.tone === 'on', part, charge: stats.soc, mood, fed: fedBy(live.map(({ st }) => st.status.value!)) }
})

const chips = computed(() => {
  const s = home.value.stats
  const chip = (icon: 'batt' | 'plug' | 'sun', name: string, value: string | undefined, note: string) => ({ icon, name, value: value ?? '—', note: props.mode === 'detail' ? note : '' })
  return [
    chip('batt', tr`Заряд`, s ? `${num(s.soc)} %` : undefined, [s && tr`${num(s.kwh, 2)} з ${num(s.capKwh, 2)} kWh`, tr`рег. 56`].filter(Boolean).join(' · ')),
    chip('plug', tr`Споживання`, s ? `${s.useW} W` : undefined, tr`вихід · рег. 39`),
    chip('sun', tr`Сонце`, s ? `${s.sunW} W` : undefined, tr`DC-вхід · рег. 4`),
  ]
})
</script>

<template>
  <section class="card hero" aria-labelledby="now-h" data-grows>
    <div class="in">
      <div class="top">
        <div class="say">
          <p class="date">{{ date }}</p>
          <h1 id="now-h">{{ say.head }}</h1>
          <p>{{ say.text }}</p>
          <p v-if="id === null && cloud.state.value === 'out'">{{ tr`Уже додавали на іншому пристрої? Увійдіть в акаунт — вона з’явиться тут.` }}</p>
        </div>
        <div v-if="next" class="next">
          <p class="k"><HalcyonIcon name="cal" :size="14" />{{ tr`Наступне відключення` }}</p>
          <b>{{ cap(next.when) }}</b>
          <p>{{ next.need > 100 ? tr`треба понад 100 %, буде ≈ ${next.will} %` : tr`треба ≥ ${next.need} %, буде ≈ ${next.will} %` }}<span v-if="next.ok" class="ok"> ✓</span><span v-else class="bad"> · {{ next.tip }}</span></p>
          <p v-if="seenNote(batteries, now)">{{ seenNote(batteries, now) }}</p>
        </div>
      </div>
      <Room v-bind="room" class="foot">
        <ul class="chips">
          <li v-for="c in chips" :key="c.icon">
            <span class="ic"><HalcyonIcon :name="c.icon" :size="16" /></span>
            <div><b>{{ c.value }}</b><span>{{ c.name }}</span><small v-if="c.note">{{ c.note }}</small></div>
          </li>
        </ul>
      </Room>
    </div>
  </section>
</template>

<style scoped>
/* Laid out by its own width: a block of a grid is not as wide as the window. */
.hero { container-type: inline-size; padding: 0; overflow: hidden; }
.in { --x: 24px; display: flex; flex-direction: column; justify-content: space-between; }

.top { display: flex; align-items: flex-start; justify-content: space-between; gap: 18px; padding: 22px var(--x) 4px; }

.say { flex: 0 1 440px; min-width: 0; }
.say p { margin: 0; font-size: 15px; color: var(--text-2); text-wrap: pretty; }
.say p + p { margin-top: 8px; }
.say .date { font-size: 13px; line-height: 1.35; }
h1 { margin: 6px 0 8px; font-size: 40px; line-height: 1.05; font-weight: 660; letter-spacing: -0.025em; text-wrap: balance; }

/* What lies on the floor of the room has a ground of its own: its text reads the same whatever the hour. */
.next, .chips li { background: var(--raised-solid); border: 1px solid var(--line); border-radius: 16px; }
.chips li { background: color-mix(in srgb, var(--surface-solid) 94%, transparent); }
.next { flex: 0 0 252px; padding: 12px 14px; }
.next p { margin: 0; font-size: 12px; line-height: 1.4; color: var(--text-2); }
.next b { display: block; margin: 6px 0 2px; font-size: 15px; font-weight: 640; }
.next .k { display: flex; align-items: center; gap: 6px; font-weight: 560; }
.ok { color: var(--ok); }
.bad { color: var(--warn); font-weight: 560; }

.chips { display: flex; flex-wrap: wrap; gap: 10px; margin: 0; padding: 10px var(--x) 20px; list-style: none; }
.chips li { display: flex; align-items: center; gap: 10px; padding: 9px 14px 9px 10px; }
.chips .ic { flex: none; display: grid; place-items: center; width: 32px; height: 32px; border-radius: 50%; border: 1px solid var(--line); }
.chips b { display: block; font-size: 15px; font-weight: 640; white-space: nowrap; }
.chips span, .chips small { display: block; font-size: 12px; color: var(--text-2); }
.chips small { font-size: 11px; color: var(--muted); }

/* A narrow card: one under another, the three numbers in a row of equals. */
@container (max-width: 640px) {
  .top { flex-direction: column; align-items: stretch; gap: 16px; }
  .say, .next { flex: none; }
  .in { --x: 18px; }
  .top { padding-top: 18px; }
  h1 { font-size: 31px; }
  .chips { display: grid; grid-template-columns: repeat(3, minmax(min-content, 1fr)); gap: 8px; }
  .chips li { flex-direction: column; align-items: flex-start; gap: 6px; padding: 10px; }
}
/* Two thirds of the twelve columns: as tall as the schedule and the scenarios beside it. On a grid with places the height
   is the user's. */
@media (min-width: 1254px) {
  @container (min-width: 700px) and (max-width: 900px) { .in { min-height: var(--hero-h, 434px); } }
}
</style>
