<script setup lang="ts">
// «Циферблат»: the charge on a dial of sixty ticks, the sources on its left and the outputs on its right; in a narrow
// card top to bottom.
import { computed } from 'vue'
import { flowSentence, type Flow } from '../devices/fossibot/flow'
import HalcyonIcon from '../skins/halcyon/HalcyonIcon.vue'
import { dialTicks } from './dial'

// still: old numbers, nothing runs. state: the card's word for what the battery does now.
const props = defineProps<{ flow: Flow; still?: boolean; state: { text: string; tone: string } }>()

/** A node, its wire and where its words stand: beside it (1 right, -1 left) or under it. */
const beside = (x: number, y: number, side: 1 | -1, wire: string) => ({ x, y, wire, tx: x + 40 * side, ty: y - 3, anchor: side > 0 ? 'start' : 'end' })
const under = (x: number, y: number, wire: string) => ({ x, y, wire, tx: x, ty: y + 46, anchor: 'middle' })
const DRAWINGS = [
  {
    id: 'wide',
    box: '0 0 760 300',
    c: { cx: 380, cy: 150, r: 106 },
    sides: [
      [90, 210].map((y) => beside(120, y, -1, `M147 ${y} C210 ${y} 220 150 268 150`)),
      [62, 150, 238].map((y) => beside(605, y, 1, `M492 150 C536 150 545 ${y} 577 ${y}`)),
    ],
  },
  {
    id: 'tall',
    box: '0 0 320 494',
    c: { cx: 160, cy: 225, r: 96 },
    sides: [
      [beside(110, 34, -1, 'M110 61 C110 110 160 100 160 123'), beside(210, 34, 1, 'M210 61 C210 110 160 100 160 123')],
      [54, 160, 266].map((x) => under(x, 420, `M160 327 C160 361 ${x} 351 ${x} 392`)),
    ],
  },
]
const ICONS = [['plug', 'sun'], ['plug', 'usb', null]] as const // the 12 V output is signed in words

const drawings = computed(() => {
  const parts = [[props.flow.grid, props.flow.solar], props.flow.outputs]
  return DRAWINGS.map((d) => ({
    ...d,
    ticks: dialTicks(props.flow.soc, d.c),
    sides: d.sides.map((side, i) => side.map((s, k) => ({ ...s, part: parts[i][k], icon: ICONS[i][k] }))),
  }))
})
// Two words too long for the dial go one under the other.
const words = computed(() => (props.state.text.length > 12 ? props.state.text.split(' ') : [props.state.text]))
</script>

<template>
  <div class="flowdial" :class="[state.tone, { still }]">
    <svg v-for="d in drawings" :key="d.id" :class="d.id" :viewBox="d.box" role="img" :aria-label="flowSentence(flow)">
      <template v-for="(side, i) in d.sides" :key="i">
        <g v-if="i" text-anchor="middle">
          <line v-for="(t, k) in d.ticks" :key="k" :class="['tick', { on: t.on }]" :x1="t.x1" :y1="t.y1" :x2="t.x2" :y2="t.y2" />
          <text v-for="(w, k) in words" :key="w" :x="d.c.cx" :y="d.c.cy - 26 - 17 * (words.length - 1 - k)" class="word">{{ w }}</text>
          <text :x="d.c.cx" :y="d.c.cy + 16" class="pct">{{ flow.soc }} %</text>
          <text :x="d.c.cx" :y="d.c.cy + 38" class="kwh">{{ flow.kwh }} kWh</text>
        </g>
        <g v-for="n in side" :key="n.part.label" :class="[i ? 'out' : 'in', { on: n.part.on, live: n.part.live }]">
          <path :class="['flow', { live: n.part.live }]" :d="n.wire" />
          <circle :cx="n.x" :cy="n.y" r="27" />
          <HalcyonIcon v-if="n.icon" class="mark" :name="n.icon" :size="22" :x="n.x - 11" :y="n.y - 11" />
          <text v-else :x="n.x" :y="n.y + 5" text-anchor="middle" class="mark sign">12V</text>
          <text :x="n.tx" :y="n.ty" :text-anchor="n.anchor" class="name">{{ n.part.label }}</text>
          <text :x="n.tx" :y="n.ty + 19" :text-anchor="n.anchor" class="value">{{ n.part.text }}</text>
        </g>
      </template>
    </svg>
  </div>
</template>

<style scoped>
.flowdial { container-type: inline-size; --fill: var(--ok-fill); }
.flowdial.warn { --fill: var(--warn-fill); }
.flowdial.muted { --fill: var(--muted); }
.wide, .tall { display: block; width: 100%; height: auto; margin: 0 auto; }
.wide { max-width: 860px; }
.tall { max-width: 380px; }

.tick { stroke: var(--idle); stroke-width: 3; stroke-linecap: round; }
.tick.on { stroke: var(--fill); }
.word { font-size: 12.5px; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; fill: var(--muted); }
.pct { font: 650 44px var(--display); letter-spacing: -0.02em; fill: var(--text); }
.kwh { font-size: 13px; fill: var(--text-2); }

.in { --c: var(--info-fill); --t: var(--info); }
.out { --c: var(--warn-fill); --t: var(--warn); }
.still .in, .still .out { --c: var(--muted); --t: var(--text-2); }
.flow { fill: none; stroke: var(--idle); stroke-width: 2; }
circle { fill: var(--surface-3); stroke: var(--line); }
.mark, .value { color: var(--muted); }
.on .mark, .on .value { color: var(--text-2); }
.live .mark, .live .value { color: var(--t); }
.live circle { fill: color-mix(in srgb, var(--c) 14%, transparent); stroke: color-mix(in srgb, var(--c) 50%, transparent); }
.name { font-size: 15px; fill: var(--text); }
.value { font-size: 14px; fill: currentColor; }
.live .value { font-weight: 650; }
.sign { font-size: 13px; font-weight: 700; fill: currentColor; }

.flow.live { stroke: var(--c); stroke-width: 2.2; stroke-dasharray: 6 6; animation: run 1.1s linear infinite; }
.still .flow.live { animation: none; }
@keyframes run { to { stroke-dashoffset: -12; } }
@media (prefers-reduced-motion: reduce) { .flow.live { animation: none; } }

/* The drawing scales with the card: where it gets small its words get bigger, so none shows under 11 px. */
@container (min-width: 560px) { .tall { display: none; } }
@container (max-width: 559.98px) { .wide { display: none; } }
@container (min-width: 560px) and (max-width: 679px) { .name, .value, .word, .kwh, .sign { font-size: 15px; } .word { letter-spacing: 0.04em; } }
@container (max-width: 319px) { .name, .value, .word, .kwh, .sign { font-size: 15px; } .word { letter-spacing: 0; text-transform: none; } }
</style>
