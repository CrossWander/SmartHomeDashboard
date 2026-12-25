<script setup lang="ts">
// The stations on Halcyon's wall (mockups wall-off-1280.png, wall-on-1280.png): a card each, the charge as a dial, till when
// it lasts or when it is full. One station has the room of two.
import { computed } from 'vue'
import { dialTicks } from '../../components/dial'
import { useWall } from '../../components/wall/useWall'
import { wallStation } from '../../components/wall/wallWords'
import { stationLabels } from '../../devices/core/overview'

const { list } = useWall()
const whole = (s: string) => s.replace(/ (?=[W%])/g, '\u00a0') // a number is not torn from its unit
const cards = computed(() => {
  const names = stationLabels(list.value)
  // Not the station that is not there yet: the headline says so.
  return list.value.flatMap((i, k) => (i.blank && !i.status ? [] : [{ ...wallStation(i, names[k]), ticks: dialTicks(i.status?.soc ?? 0, { cx: 58, cy: 58, r: 54 }) }]))
})
</script>

<template>
  <div v-if="cards.length" class="wcharge" :class="{ one: cards.length === 1 }" :style="{ '--k': Math.min(1, 2 / cards.length) }" data-block="wallCharge">
    <div class="in">
      <div v-for="c in cards" :key="c.name" class="st" :class="[c.tone, { low: c.low }]">
        <div class="dial">
          <svg viewBox="0 0 116 116" aria-hidden="true"><line v-for="(t, k) in c.ticks" :key="k" :class="{ on: t.on }" :x1="t.x1" :y1="t.y1" :x2="t.x2" :y2="t.y2" /></svg>
          <b>{{ c.soc ?? '—' }}<small v-if="c.soc !== null"> %</small></b>
        </div>
        <div class="words">
          <p class="name">{{ c.name }}</p>
          <p class="main">{{ c.main }}</p>
          <p v-if="c.sub">{{ whole(c.sub) }}<template v-if="c.warn"> · <em>{{ c.warn }}</em></template></p>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* The mockup's measures in em of the card's main line, 24 of its pixels; --k: three stations and more are drawn smaller, to
   take the height of two. Laid out by its own width: as many cards in a row as fit. */
.wcharge { container-type: inline-size; font-size: calc(24 * var(--s) * var(--k)); }
.in { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, max(13em, 160px)), 1fr)); gap: 0.6em; }
.st { --c: var(--axis); display: grid; grid-template-columns: min(4.85em, 30%) minmax(0, 1fr); align-items: center; gap: 0.75em; padding: 0.67em 0.83em; border: 1px solid var(--line); border-radius: min(var(--radius-card), 1.1em); background: var(--surface); }
.st.off { --c: var(--warn-fill); }
.st.off.low { --c: var(--err-fill); }
.st.charge { --c: var(--ok-fill); }
.dial { container: dial / inline-size; position: relative; aspect-ratio: 1; }
svg { display: block; width: 100%; }
line { stroke: var(--idle); stroke-width: 2.6; stroke-linecap: round; }
line.on { stroke: var(--c); }
.dial b { position: absolute; inset: 0; display: grid; grid-auto-flow: column; place-content: center; align-items: baseline; font: 660 max(12px, 26cqw) / 1 var(--display); letter-spacing: -0.03em; white-space: pre; }
.dial small { font: 500 max(11px, 14.5cqw) / 1 var(--font); letter-spacing: 0; color: var(--text-2); }
.words { min-width: 0; overflow-wrap: anywhere; }
p { margin: 0; font-size: max(11px, 0.625em); line-height: 1.35; color: var(--text-2); }
.name { color: var(--muted); }
.main { margin: 0.05em 0; font-size: max(13px, 1em); font-weight: 640; line-height: 1.2; letter-spacing: -0.01em; color: var(--text); }
.charge .main { color: var(--ok); }
em { font-style: normal; color: var(--warn); }

/* One station: a dial to be read from across the room, over its words; in a wide block beside them. */
.one .st { grid-template-columns: minmax(0, 1fr); justify-items: center; gap: 0.4em; padding: 0.9em 0.83em; text-align: center; }
.one .dial { width: 8.35em; }
.one .dial b { font-size: 29cqw; }
.one p { font-size: max(12px, 0.75em); }
.one .main { font-size: max(15px, 1.34em); }
/* Too small for a number inside: the number alone. */
@container dial (max-width: 44px) { svg { visibility: hidden; } }
@container (min-width: 23em) {
  .one .st { grid-template-columns: auto minmax(0, 1fr); justify-items: start; gap: 1.4em; padding-inline: 1.4em; text-align: left; }
}
</style>
