<script setup lang="ts">
// «Батарея»: the station's charge as a dial of sixty ticks, for how long it lasts or when it is full, and what comes in,
// goes out and where the charging stops.
import { computed, reactive, type Ref } from 'vue'
import { storedKWh } from '../devices/core/energy'
import { useStationName } from '../devices/core/name'
import { useStation, useStations } from '../devices/core/stations'
import type { Status } from '../devices/fossibot/protocol'
import { dialPoint, dialTicks } from './dial'
import { useRunway } from './useRunway'

const { status, settings, lastUpdate, live, deviceName, driver } = useStation()
const name = useStationName(deviceName, driver.model)
const alone = computed(() => useStations().list.value.length < 2) // with several the grid names the block's station above it
const limit = computed(() => settings.value?.chargeLimit)
// Drawn only with a reading (needsReading of the block).
const { runway, head, state, sub } = useRunway(reactive({ status: status as Ref<Status>, stale: computed(() => !live.value), asOf: lastUpdate, limit }))

const ticks = computed(() => dialTicks(status.value!.soc, { cx: 120, cy: 120, r: 110 }))
const end = computed(() => dialPoint(status.value!.soc / 100, { cx: 120, cy: 120, r: 82 }))

const num = (v: number) => String(v).replace('.', ',')
const time = computed(() => {
  if (!live.value) return '' // «до 17:45» of old data would read as today
  const r = runway.value
  const v = head.value?.value ?? ''
  const long = v.startsWith('понад')
  if (r.kind === 'discharging') return long ? v : `до ${v}`
  if (r.kind !== 'charging') return ''
  const what = r.balancing ? 'закінчить' : (limit.value ?? 100) < 100 ? `до ${limit.value} %` : 'повна'
  return `${what} ${long ? `за ${v}` : v.replace(/^(\D*)/, '$1о ')}` // «завтра о 09:40»
})
// Breaks, when it must, after the dot.
const line = computed(() => [time.value, `${storedKWh(status.value!.soc, driver.capacityWh).toFixed(2).replace('.', ',')}\u00a0kWh`].filter(Boolean).join('\u00a0· '))
</script>

<template>
  <section v-if="status" class="card" :class="state.tone" aria-labelledby="dial-h">
    <div class="head"><h2 id="dial-h">Батарея</h2><span v-if="alone" class="side">{{ name }}</span></div>
    <div class="in">
      <div class="dial" data-grows>
        <svg viewBox="0 0 240 240" aria-hidden="true">
          <line v-for="(t, k) in ticks" :key="k" :class="{ on: t.on }" :x1="t.x1" :y1="t.y1" :x2="t.x2" :y2="t.y2" />
          <circle :cx="end.x" :cy="end.y" r="5" />
        </svg>
        <div class="mid"><span class="state">{{ state.text }}</span><b>{{ num(status.soc) }} %</b><span>{{ line }}</span></div>
      </div>
      <ul>
        <li><b>{{ status.inTotal }} W</b><span>Вхід</span></li>
        <li><b>{{ status.outTotal }} W</b><span>Вихід</span></li>
        <li><b>{{ limit === undefined ? '—' : `${limit} %` }}</b><span>Межа</span></li>
      </ul>
    </div>
    <p v-if="sub.lost">{{ sub.text }}</p>
  </section>
</template>

<style scoped>
.card { container-type: inline-size; display: flex; flex-direction: column; gap: 14px; padding: 20px; --fill: var(--ok-fill); }
.card.warn { --fill: var(--warn-fill); }
.card.muted { --fill: var(--muted); }
.head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 4px 10px; }
h2 { font-size: 17px; font-weight: 620; }
.side { font-size: 13px; color: var(--muted); overflow-wrap: anywhere; }
.in { display: flex; flex-direction: column; align-items: center; gap: 14px; }
/* A square; a taller block gives it --grow more height, and width while there is any. The drawing keeps to the middle. */
.dial { position: relative; flex: none; width: min(100%, 230px + var(--grow, 0px)); }
.dial::before { content: ''; display: block; width: min(100%, 230px); aspect-ratio: 1; margin-bottom: var(--grow, 0px); }
svg { position: absolute; inset: 0; width: 100%; height: 100%; }
line { stroke: var(--idle); stroke-width: 3; stroke-linecap: round; }
line.on { stroke: var(--fill); }
circle { fill: var(--text); }
/* Its words grow with it from 230 px up. */
.mid { container-type: inline-size; position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; text-align: center; }
.mid span { max-width: 58%; font-size: max(13px, 5.6cqi); color: var(--text-2); text-wrap: balance; }
.mid .state { font-size: max(11px, 4.7cqi); font-weight: 600; letter-spacing: 0.1em; text-transform: uppercase; color: var(--muted); }
.mid b { font: 650 max(48px, 20.8cqi)/1.05 var(--display); letter-spacing: -0.03em; white-space: nowrap; }
ul { display: grid; grid-template-columns: repeat(3, minmax(min-content, 1fr)); gap: 8px; width: 100%; margin: 0; padding: 0; list-style: none; }
li { padding: 10px 6px; border-radius: 12px; background: var(--surface-3); text-align: center; }
li b { display: block; font-size: 15px; font-weight: 620; }
li span { font-size: 12px; color: var(--muted); }
p { margin: 0; font-size: 13px; color: var(--warn); }
/* A wide card: the three numbers beside the dial. */
@container (min-width: 460px) {
  /* The row is taller by --grow whichever of the two is the taller one; both stand in its middle. */
  .in { flex-direction: row; justify-content: center; gap: 28px; padding-bottom: var(--grow, 0px); }
  .dial { width: clamp(230px, 100cqi - 228px, 230px + var(--grow, 0px)); margin-bottom: calc(var(--grow, 0px) * -1); }
  ul { position: relative; top: calc(var(--grow, 0px) / 2); grid-template-columns: minmax(0, 1fr); max-width: 200px; }
}
</style>
