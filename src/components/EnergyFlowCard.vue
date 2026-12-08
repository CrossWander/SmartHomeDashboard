<script setup lang="ts">
// "Потоки енергії": how long the charge lasts on top, where power comes from and where it goes in the drawing
// chosen in the settings, and the scheduled power return at the bottom — the whole answer in one card.
import { computed } from 'vue'
import type { BatteryDraw } from '../devices/core/energy'
import { formatDuration } from '../devices/core/runway'
import { acOutEstimateW } from '../devices/fossibot/energy'
import { flowOf } from '../devices/fossibot/flow'
import type { Status } from '../devices/fossibot/protocol'
import FlowArcs from './FlowArcs.vue'
import FlowRing from './FlowRing.vue'
import FlowStrip from './FlowStrip.vue'
import { flowView } from './flowView'
import { useRunway } from './useRunway'

// stale: the numbers are old (no link) — the card dims and nothing runs. asOf: when they were read. limit: the charge limit, %.
// draw: what the battery really gives over the last 30 minutes, when it is counted; instant: the same now, from the station's forecast.
const props = defineProps<{ status: Status; stale?: boolean; asOf?: number | null; limit?: number; draw?: BatteryDraw | null; instant?: BatteryDraw | null }>()
const flow = computed(() => flowOf(props.status))
const { returnAt, runway, head, grid, vs, sub, scheduled } = useRunway(props)

const state = computed(() => {
  const f = flow.value
  if (props.stale) return { text: 'Немає зв’язку', tone: 'muted' }
  if (f.net < -4) return { text: 'Від батареї', tone: 'warn' }
  if (f.net > 4) return { text: 'Заряджається', tone: 'info' }
  return f.grid.on ? { text: 'Від мережі', tone: 'ok' } : { text: 'Без навантаження', tone: 'muted' }
})
const battery = computed(() => {
  const n = flow.value.net
  // What the appliances take, not the battery's loss: next to «З батареї йде» the two would read as one number.
  return n < -4 ? `Прилади беруть ${props.status.outTotal} W` : n > 4 ? `Батарея отримує ${n} W` : 'Батарея не заряджається й не розряджається'
})
// Now, from the forecast, so switching something off shows in a minute; the 30-minute average after it as the check.
const drawLine = computed(() => {
  const { instant, draw } = props
  const d = instant ?? draw
  if (!d || props.stale) return ''
  const tail = !instant ? ' (за 30 хв)' : draw ? `; за 30 хв у середньому ~${draw.lossW} W` : ''
  return `З батареї йде ~${d.fromBatteryW} W: ${d.outW} W приладам, ~${d.lossW} W — на саму станцію${tail}`
})
// The station spends on itself half of what the sockets give or more: most of that is the sockets' inverter, so say
// what to do. Not «more than they give»: at 42–65 W out and ~45–58 W own the two cross every few seconds (live
// 2026-12-08), and the smoothed draw lags the output, so the hint blinked.
// ponytail: one threshold, it can still blink at ~2× the own draw (~110 W); hysteresis if a load sits there.
const idleHint = computed(() => {
  const ac = acOutEstimateW(props.status)
  const loss = props.instant?.lossW
  if (props.stale || ac === null || !loss || loss * 2 < ac) return ''
  const now = ac < 5 ? 'Розетки увімкнені, але нічого не беруть' : `Розетки віддають ~${ac} W`
  return `${now}, а станція сама бере ~${loss} W — здебільшого це інвертор розеток. Що можна, живіть від USB-C чи 12 V, а розетки вимкніть.`
})
</script>

<template>
  <section class="card stack flows" :class="{ faded: stale }" aria-labelledby="flows-h">
    <div class="head">
      <div class="answer">
        <h2 id="flows-h" class="label">{{ head ? head.label : 'Батарея' }}</h2>
        <div class="row">
          <span class="when" :class="stale ? 'stale' : runway.kind === 'discharging' ? 'warn' : 'ok'">{{ head ? head.value : 'Не розряджається' }}</span>
          <span class="sub" :class="{ lost: sub.lost }">{{ sub.text }}</span>
        </div>
      </div>
      <span class="state" :class="state.tone">{{ state.text }}</span>
    </div>
    <FlowStrip v-if="flowView === 'strip'" :flow="flow" :still="stale" />
    <FlowArcs v-else-if="flowView === 'arcs'" :flow="flow" />
    <FlowRing v-else :flow="flow" :still="stale" />
    <div class="foot">
      <div>
        <p>{{ battery }}</p>
        <p v-if="drawLine" class="draw">{{ drawLine }}</p>
      </div>
      <!-- With the grid on the light is already here: nothing to ask. -->
      <label v-if="!grid" class="field">
        <span>Світло за графіком о</span>
        <input v-model="returnAt" type="time" />
        <span v-if="scheduled" class="src">з графіка черги {{ scheduled }}</span>
      </label>
    </div>
    <p v-if="idleHint" class="hint">{{ idleHint }}</p>
    <p v-if="vs" class="verdict" :class="vs.reaches ? 'ok' : 'warn'">
      <template v-if="vs.reaches">Світло ~{{ vs.when }}: дотягне із запасом {{ formatDuration(vs.marginMin) }}.</template>
      <template v-else>
        Світло ~{{ vs.when }}: не вистачить ~{{ formatDuration(-vs.marginMin) }}.
        {{ vs.maxLoadW < 10 ? 'Не дотягне навіть без навантаження.' : `Тримайте навантаження до ${vs.maxLoadW} W (зараз ${status.outTotal} W).` }}
      </template>
    </p>
  </section>
</template>

<style scoped>
.head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.answer { min-width: 0; }
.label { font-family: inherit; font-size: 14px; font-weight: 500; color: var(--muted); }
.row { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 14px; margin-top: 4px; }
.when { font: 800 clamp(26px, 6vw, 36px) / 1.1 var(--display); letter-spacing: -0.02em; }
.when.warn { color: var(--warn); }
.when.ok { color: var(--ok); }
.when.stale { color: var(--muted); }
.sub { font-size: 15px; color: var(--text-2); }
.sub.lost { color: var(--warn); }
.state { flex: none; font-size: 13px; font-weight: 600; }
.state.warn { color: var(--warn); }
.state.info { color: var(--info); }
.state.ok { color: var(--ok); }
.state.muted { color: var(--muted); }
.foot { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 16px; }
.foot p { margin: 0; font-size: 15px; color: var(--text-2); }
.foot .draw { margin-top: 2px; font-size: 13px; color: var(--muted); }
.field { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; font-size: 14px; color: var(--muted); }
.src { font-size: 12px; }
.field input { min-height: 40px; padding: 0 12px; font: inherit; font-size: 15px; color: var(--text); background: var(--raised); border: 1px solid var(--line); border-radius: 9px; }
.verdict, .hint { margin: 0; padding: 12px 14px; border-radius: 12px; font-size: 14px; line-height: 1.45; }
.hint { background: var(--raised); border: 1px solid var(--line); color: var(--text-2); }
.verdict.ok { background: #12201A; border: 1px solid #1E4A33; color: var(--text); }
.verdict.warn { background: #211B11; border: 1px solid #4A3B1C; color: var(--text); }
.faded > :not(.head) { opacity: 0.55; }
</style>
