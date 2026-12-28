<script setup lang="ts">
// «Станції і пристрої»: a tile a station — it floats on its charge: the higher the water, the more there is — and one to
// add another. The detailed mode puts every figure of the station on its tile.
import { computed } from 'vue'
import { useAddStation } from '../../components/useAddStation'
import { stationCard, stationLabels, useStationInputs } from '../../devices/core/overview'
import { runwayOf } from '../../devices/core/runway'
import { useStations } from '../../devices/core/stations'
import type { Mood } from './scene'
import StationPic from './StationPic.vue'
import { tr } from '../../i18n/tr'

defineProps<{ mode: 'simple' | 'detail' }>()
const { select } = useStations()
const { adding, error, add } = useAddStation()
const inputs = useStationInputs()

const tiles = computed(() => {
  const names = stationLabels(inputs.value.map((x) => x.input))
  return inputs.value.flatMap(({ st, input }, i) => {
    if (input.blank) return [] // the new visitor's station-to-be is none yet: the tile to add one stands for it
    const s = input.status
    const card = stationCard(input)
    const live = input.state === 'connected'
    const runs = s && live ? runwayOf(s, input.now).kind : 'idle'
    const mood: Mood = !live ? 'asleep' : card.tone === 'warn' || card.tone === 'err' ? 'worried' : runs === 'charging' ? 'happy' : 'calm'
    return {
      st,
      card,
      live,
      mood,
      runs,
      on: live ? st.status.value?.outputs : undefined,
      name: names[i],
      word: runs === 'discharging' && card.tone === 'ok' ? tr`Від батареї` : card.word,
      soc: card.value,
      level: s?.soc ?? 0,
      floor: s?.floor,
      power: !s ? null : runs === 'charging' ? { v: `+${s.inTotal} W`, k: tr`Вхід` } : { v: `${s.outTotal} W`, k: tr`Вихід` },
      // The power is said above: the note begins after it.
      sub: [card.rest, live && (st.state.value === 'connected' ? 'Bluetooth' : tr`з хмари`)].filter(Boolean).join(' · '),
    }
  })
})

const WAVE = `M0 14V7Q12.5 0 25 7${Array.from({ length: 7 }, (_, i) => `T${i * 25 + 50} 7`).join('')}V14Z`
</script>

<template>
  <section class="card" aria-labelledby="dev-h">
    <div class="head">
      <h2 id="dev-h">{{ tr`Станції і пристрої` }}</h2>
      <span v-if="tiles.length" class="side">{{ tr`${tiles.filter((t) => t.live).length} з ${tiles.length} на зв’язку` }}</span>
    </div>
    <div class="tiles">
      <a v-for="(t, i) in tiles" :key="i" class="tile sea" :class="[t.mood, t.runs]" :style="{ '--level': t.level }" :href="t.card.href" @click="select(t.st)">
        <span class="tank">
          <span class="water" aria-hidden="true">
            <svg class="wave back" viewBox="0 0 200 14" preserveAspectRatio="none"><path :d="WAVE" /></svg><svg class="wave" viewBox="0 0 200 14" preserveAspectRatio="none"><path :d="WAVE" /></svg>
            <template v-if="t.runs === 'charging'"><i v-for="n in 6" :key="n" :style="{ left: `${n * 15 - 6}%`, animationDelay: `${n * -0.55}s` }" /></template>
            <StationPic class="boat" :mood="t.mood" :usb="t.on?.usb" :ac="t.on?.ac" :dc="t.on?.dc" :lamp="t.on?.light" />
          </span>
          <small v-if="t.floor" class="limit" :style="{ '--level': t.floor }">{{ tr`поріг ${t.floor} %` }}</small>
          <span class="nums">
            <span><b>{{ t.soc }}</b><small>{{ tr`Заряд` }}</small></span>
            <span v-if="t.power"><b>{{ t.power.v }}</b><small>{{ t.power.k }}</small></span>
          </span>
        </span>
        <span class="plate">
          <span class="who"><b>{{ t.name }}</b><span class="word" :class="t.card.tone">{{ t.word }}</span></span>
          <small>{{ t.sub }}</small>
          <span v-if="mode === 'detail'" class="more">
            <span v-for="(r, i) in t.card.details" :key="i"><small>{{ r.k }}</small><small>{{ r.v }}</small></span>
            <small v-if="t.card.tech" class="tech">{{ t.card.tech }}</small>
          </span>
        </span>
      </a>
      <button type="button" class="tile dash" :disabled="adding" @click="add">
        <b><span aria-hidden="true">+ </span>{{ tr`Додати станцію` }}</b><small :class="{ error }" role="status">{{ error || tr`виберіть її у списку Bluetooth` }}</small>
      </button>
    </div>
  </section>
</template>

<style scoped>
.card { container-type: inline-size; padding: 20px; }
.head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 4px 10px; margin-bottom: 14px; }
h2 { font-size: 17px; font-weight: 620; }
.side { font-size: 13px; color: var(--muted); }
/* As many in a row as fit, and the last ones take what is left of theirs. */
.tiles { display: flex; flex-wrap: wrap; gap: 10px; }
.tile { flex: 1 1 176px; min-width: 0; display: flex; flex-direction: column; justify-content: space-between; gap: 10px; min-height: 154px; padding: 14px; border: 0; border-radius: var(--radius-tile); background: var(--surface-3); color: var(--text); font-weight: 400; text-align: left; text-decoration: none; }
.tile b { font-size: 14px; font-weight: 620; overflow-wrap: anywhere; }
.tile small { display: block; font-size: 12px; color: var(--text-2); }

/* The water is counted from the foot of the tank, and leaves the station room to float when it is full; under the tank it
   goes on behind the words. */
.sea { --boat: 108px; --deep: var(--water, var(--info-fill)); container-type: inline-size; flex-basis: 250px; gap: 0; padding: 0; overflow: hidden; }
.tank { position: relative; display: block; flex: 1; min-height: 156px; }
.water, .limit { position: absolute; right: 0; left: 0; }
.water { --under: 400px; bottom: calc(-1 * var(--under)); height: calc((100% - var(--boat) * 0.74) * var(--level) / 100 + var(--under)); --top: color-mix(in srgb, var(--deep) 42%, var(--surface-solid)); background: linear-gradient(var(--top), color-mix(in srgb, var(--deep) 66%, var(--surface-solid)) 260px); transition: height 0.8s; }
.wave { position: absolute; top: -11px; left: 0; width: 200%; height: 12px; fill: var(--top); animation: wave 9s linear infinite; }
.wave.back { top: -15px; height: 15px; fill: color-mix(in srgb, var(--deep) 22%, transparent); animation: wave 14s linear infinite reverse; }
.boat { position: absolute; right: 18px; bottom: calc(100% - 9px); width: var(--boat); transform-origin: 50% 90%; animation: rock 5s ease-in-out infinite; }
.water i { position: absolute; bottom: var(--under); width: 7px; height: 7px; border: 1.5px solid rgb(255 255 255 / 0.85); border-radius: 50%; opacity: 0; animation: bubble 3.4s infinite; }
.tile .limit { box-sizing: border-box; bottom: 0; height: calc((100% - var(--boat) * 0.74) * var(--level) / 100 + 17px); padding-left: 14px; font-size: 11px; line-height: 16px; color: var(--text); }
.limit::after { content: ''; position: absolute; top: 16px; right: 0; left: 0; border-top: 1.5px dashed color-mix(in srgb, var(--text) 45%, transparent); }
.asleep .water, .asleep.sea { --deep: var(--muted-2); }
.asleep :is(.water, .wave, .boat) { animation: none; }

.tile .nums { position: absolute; top: 12px; left: 12px; display: flex; gap: 4px 14px; }
.nums { padding: 7px 11px; border-radius: 14px; background: color-mix(in srgb, var(--surface-solid) 90%, transparent); }
.nums b { font-size: 17px; white-space: nowrap; }
.plate { position: relative; display: grid; gap: 3px; margin: 10px; padding: 10px 12px; border-radius: 14px; background: color-mix(in srgb, var(--surface-solid) 94%, transparent); }
.who { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 4px 10px; }
.word { padding: 3px 9px; border-radius: 999px; background: var(--raised); font-size: 11px; font-weight: 600; }
.word:is(.ok, .info) { background: var(--ok-bg); color: var(--ok); }
.word.warn { background: var(--warn-bg); color: var(--warn); }
.word.err { color: var(--err); }
.more { margin-top: 5px; padding-top: 8px; border-top: 1px solid var(--line); }
.more > span { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0 8px; }
.tile .tech { overflow-wrap: anywhere; font-family: ui-monospace, Consolas, monospace; font-size: 11px; }

.dash { align-items: center; justify-content: center; gap: 6px; min-height: 118px; border: 1.5px dashed var(--line-3); background: transparent; text-align: center; }
.dash:hover { background: var(--surface-3); }
.tile .error { color: var(--err); }

/* A narrow tile: the two numbers one under the other, beside the station. */
@container (max-width: 300px) {
  .tile .nums { flex-direction: column; }
  .boat { right: 12px; }
}
@keyframes wave { to { transform: translateX(-50%); } }
@keyframes rock { 0%, 100% { transform: rotate(-3deg); } 50% { transform: rotate(3deg) translateY(-3px); } }
@keyframes bubble { 0% { opacity: 0; transform: none; } 20% { opacity: 0.9; } 100% { opacity: 0; transform: translateY(-90px); } }
@media (prefers-reduced-motion: reduce) { .wave, .boat, .water i { animation: none; } .water { transition: none; } }
</style>
