<script setup lang="ts">
// The wall's own «Світло по годинах» (mockups wall-off-1280.png, wall-390.png): today a bar an hour, as high as the charge
// and in the colour of the light by the schedule, the outages by name, the charge now, and the nearest trouble. To be read
// from across the room: it grows with the wall, where the card of the grid keeps its size.
import { computed, useId } from 'vue'
import { useStationInputs } from '../../devices/core/overview'
import HalcyonIcon from '../../skins/halcyon/HalcyonIcon.vue'
import { useScheduleDay } from '../schedule/useScheduleDay'
import { bandsOf, compactStatus, dayPos, hourCells, sayCharge } from '../scheduleCompact'

const inputs = useStationInputs()
const { queue, now, f, limit, problem, note, nowTag, seen, emergency } = useScheduleDay(() => inputs.value.map((x) => x.st))
const id = useId() // the block may stand on a wall twice
const warn = computed(() => compactStatus(f.value, now.value).warn ?? emergency.value)
// Beside the trouble only what the tag at now does not say: one station of several is off, its charge an old one.
const more = computed(() => (warn.value && seen.value ? '' : note.value))
const TITLE = 15.5 // % of the day a title takes in one line, at the width it is shown in full
const day = computed(() => {
  const d = f.value.days[0]
  return d && { start: d.start, cells: hourCells(d, now.value), ...bandsOf(d, TITLE) }
})
// Apart, for a card where only the times fit over a band.
const times = (title: string) => title.replace(/^Без світла ?/, '')
const said = computed(() => (day.value ? `Сьогодні по годинах. ${day.value.bands.map((b) => b.title).join(', ') || 'Відключень немає'}. ${sayCharge(day.value.cells)}` : ''))
</script>

<template>
  <section class="wsched" :aria-labelledby="id" data-block="wallSchedule">
    <div class="head">
      <h2 :id="id">Світло по годинах<span v-if="queue"> · черга {{ queue }}</span></h2>
      <div v-if="queue && !problem && (warn || more)">
        <p v-if="warn" class="warn"><HalcyonIcon name="alert" :size="20" />{{ warn }}</p>
        <p v-if="more">{{ more }}</p>
      </div>
    </div>
    <p v-if="!queue" class="say">Вкажіть свою чергу в <a href="#site">Налаштуваннях</a> — тут з’явиться світло по годинах і заряд станції.</p>
    <p v-else-if="problem" class="say">{{ problem }}</p>
    <div v-else-if="day" class="day" :class="{ near: day.near, none: !day.bands.length }" :style="{ '--x': dayPos(now, day.start) / 100 }">
      <p v-if="day.bands.length" class="line" aria-hidden="true">Без світла {{ day.line }}</p>
      <div class="plot" role="img" :aria-label="said">
        <i v-for="b in day.bands" :key="b.from" class="band" :style="{ left: `${b.from}%`, width: `${b.to - b.from}%` }">
          <span class="title" :class="{ last: b.last }"><u v-if="times(b.title)">Без світла </u>{{ times(b.title) || b.title }}</span>
        </i>
        <i v-for="c in day.cells" :key="c.t" class="bar" :class="{ off: c.light[0] === false, unknown: c.light[0] === null, fore: c.fore, none: c.soc === null }" :style="c.soc === null ? undefined : { height: `${c.soc}%` }" :title="c.title" />
        <i v-if="limit !== null" class="limit" :style="{ bottom: `${limit}%` }" />
        <i class="now" />
        <span class="tag">{{ nowTag }}</span>
      </div>
      <div class="axis" aria-hidden="true"><span v-for="c in day.cells" :key="c.t">{{ c.hour }}</span></div>
    </div>
  </section>
</template>

<style scoped>
/* In em of the hours under the bars, 13 pixels of the mockup, so a small screen keeps them readable and the rest with them;
   the bars alone shrink with the screen (--s, --u: WallView). The least width is for a box of the free layout: it is what
   stops the text from growing into a tall narrow one, as what sticks out of a container is not measured. */
.wsched { container-type: inline-size; min-width: 23em; display: flex; flex-direction: column; padding: 1.23em 1.7em 0.77em; border: 1px solid var(--line); border-radius: min(var(--radius-card), 2em); background: var(--surface); font-size: max(11px, calc(13 * var(--s))); }
p { margin: 0; }
.head { display: flex; align-items: baseline; justify-content: space-between; gap: 0.3em 1.2em; }
.head h2 { flex: none; font: 620 1.46em / 1.35 var(--font, inherit); letter-spacing: normal; }
.head h2 span { font-weight: 500; color: var(--muted); }
.head p { font-size: 1.31em; line-height: 1.35; text-align: right; text-wrap: pretty; color: var(--text-2); }
.head .warn { font-weight: 600; color: var(--warn); }
.warn svg { display: inline-block; width: 1em; height: 1em; margin-right: 0.35em; vertical-align: -0.12em; }
.say { padding: 0.4em 0 0.8em; font-size: 1.31em; line-height: 1.4; color: var(--text-2); }

/* --up: over the bars, for the titles of the outages and for now. --bars: how low the bars may get, where the wall gives the
   block less height than it asks for. */
.day { --up: 2em; flex: 1; display: flex; flex-direction: column; }
.line { margin-top: 0.4em; font-size: 1.08em; font-weight: 600; line-height: 1.4; color: var(--warn); }
.plot, .axis { display: grid; grid-template-columns: repeat(24, minmax(0, 1fr)); }
.plot { position: relative; isolation: isolate; align-items: end; flex: 1 1 0; min-height: var(--bars, calc(110 * var(--s))); margin-top: var(--up); }
/* In a box of the free layout lower than the block asks for (WallCanvas): the bars give way, the text keeps its size. */
[data-low] .wsched { --bars: max(40px, calc(44 * var(--s))); min-height: var(--low); }
.band, .limit, .now, .tag { position: absolute; }
.band { z-index: -1; top: calc(-1 * var(--up)); bottom: 0; border-radius: 0.77em; background: var(--band); }
.title { display: none; position: absolute; top: 0.5em; left: 0.6em; font-size: 1.08em; font-style: normal; font-weight: 600; line-height: 1.3; white-space: nowrap; color: var(--warn); }
.title.last { left: auto; right: 0.6em; }
.title u { display: none; text-decoration: none; }
.bar { --c: var(--ok-fill); position: relative; min-height: 2px; margin: 0 8%; border-radius: 0.4em 0.4em 0 0; background: color-mix(in srgb, var(--c) 85%, transparent); }
.bar.off { --c: var(--warn-fill); }
.bar.unknown { --c: var(--muted); }
/* Ahead: pale and dashed, a forecast. */
.bar.fore { border: 1.5px dashed var(--c); border-bottom-width: 1px; background: color-mix(in srgb, var(--c) 26%, transparent); }
/* No charge to draw: hatched the whole height — grey for the hours nobody recorded, ahead in the colour of the light. */
.bar.none { --h: var(--muted); height: 100%; border: 0; background: repeating-linear-gradient(135deg, color-mix(in srgb, var(--h) 35%, transparent) 0 2px, transparent 2px 6px); }
.bar.none.fore { --h: var(--c); }
.limit { left: 0; right: 0; border-top: 1.5px dashed var(--err-fill); opacity: 0.8; }
.now { left: calc(var(--x) * 100%); top: -0.3em; bottom: -0.25em; width: 0.2em; margin-left: -0.1em; border-radius: 1em; background: var(--text); }
/* In the middle over now, but never past the day's ends: cqi is the block's. */
.tag {
  left: calc(var(--x) * 100%); bottom: calc(100% + 0.3em); width: max-content; max-width: 100cqi; padding: 0.2em 0.77em; border-radius: 0.77em;
  background: var(--text); color: var(--bg); font-weight: 700; line-height: 1.3;
  transform: translateX(clamp(var(--x) * -100cqi, -50%, (1 - var(--x)) * 100cqi - 100%));
}
.axis { margin-top: 0.35em; }
.axis span { justify-self: center; line-height: 1.4; color: var(--muted); }
.axis span:not(:nth-child(3n + 1)) { visibility: hidden; }

@container (max-width: 55.99em) { .head { flex-direction: column; } .head p { text-align: left; } }
@container (min-width: 45em) { .axis span:nth-child(n) { visibility: visible; } }
/* Room for the outages over their bands: their times, in a wide block with the words too; two too near stay in a line. */
@container (min-width: 56em) {
  .day:not(.near, .none) { --up: 4.3em; }
  .day:not(.near) .line, .near .title { display: none; }
  .title { display: block; }
}
@container (min-width: 84em) { .title u { display: inline; } }
</style>
