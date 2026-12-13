<script setup lang="ts">
// "Потоки енергії": how long the charge lasts on top, where power comes from and where it goes in the drawing
// chosen in the settings, and the scheduled power return at the bottom — the whole answer in one card.
import { computed } from 'vue'
import type { BatteryDraw } from '../devices/core/energy'
import { formatDuration } from '../devices/core/runway'
import { flowOf } from '../devices/fossibot/flow'
import type { Status } from '../devices/fossibot/protocol'
import FlowArcs from './FlowArcs.vue'
import FlowRing from './FlowRing.vue'
import FlowStrip from './FlowStrip.vue'
import { flowView } from './flowView'
import { useDrawLines } from './useDrawLines'
import { useRunway } from './useRunway'

// stale: the numbers are old (no link) — the card dims and nothing runs. asOf: when they were read. limit: the charge limit, %.
// draw: what the battery really gives over the last 30 minutes, when it is counted; instant: the same now, from the station's forecast.
const props = defineProps<{ status: Status; stale?: boolean; asOf?: number | null; limit?: number; draw?: BatteryDraw | null; instant?: BatteryDraw | null }>()
const flow = computed(() => flowOf(props.status, props.limit))
const { returnAt, runway, head, grid, vs, sub, scheduled } = useRunway(props)
const { drawLine, idleHint } = useDrawLines(props)

const state = computed(() => {
  const f = flow.value
  if (props.stale) return { text: 'Немає зв’язку', tone: 'muted' }
  // Says the same as the heading: a few watts from the battery are still «Від батареї», and the sun carrying the load is not «Без навантаження».
  if (f.net < -4 || runway.value.kind === 'discharging') return { text: 'Від батареї', tone: 'warn' }
  if (f.net > 4) return { text: props.status.balancing ? 'Вирівнює комірки' : 'Заряджається', tone: 'info' }
  if (f.grid.on) return { text: 'Від мережі', tone: 'ok' }
  return f.solar.on && f.outW > 0 ? { text: 'Від сонця', tone: 'ok' } : { text: 'Без навантаження', tone: 'muted' }
})
const battery = computed(() => {
  const n = flow.value.net
  // What the appliances take, not the battery's loss: next to «З батареї йде» the two would read as one number.
  // Draining with nothing plugged in: the station feeds itself, and «не розряджається» would be wrong.
  return n < -4 || runway.value.kind === 'discharging' ? `Прилади беруть ${props.status.outTotal} W` : n > 4 ? `Батарея отримує ${n} W` : 'Батарея не заряджається й не розряджається'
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
/* The badge beside the answer; a word too long to share the line («Не розряджається» on a 320 phone) sends it under. */
.head { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 4px 12px; }
.answer { flex: 1 1 0; min-width: min-content; }
.label { font-family: inherit; font-size: 14px; font-weight: 500; color: var(--muted); }
.row { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 14px; margin-top: 4px; }
.when { font: 800 clamp(26px, 6vw, 36px) / 1.1 var(--display); letter-spacing: -0.02em; }
.when.warn { color: var(--warn); }
.when.ok { color: var(--ok); }
.when.stale { color: var(--muted); }
.sub { font-size: 15px; color: var(--text-2); }
.sub.lost { color: var(--warn); }
.state { flex: none; margin-left: auto; font-size: 13px; font-weight: 600; }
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
.verdict.ok { background: var(--ok-bg); border: 1px solid var(--ok-line); color: var(--text); }
.verdict.warn { background: var(--warn-bg); border: 1px solid var(--warn-line); color: var(--text); }
.faded > :not(.head) { filter: var(--stale); }
</style>
