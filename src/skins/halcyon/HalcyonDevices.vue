<script setup lang="ts">
// «Станції і пристрої»: a tile a station — warm while it runs from its battery, green while it charges — and one to add
// another. The detailed mode puts every figure of the station on its tile.
import { computed } from 'vue'
import { useAddStation } from '../../components/useAddStation'
import { stationCard, stationLabels, useStationInputs } from '../../devices/core/overview'
import { runwayOf } from '../../devices/core/runway'
import { useStations } from '../../devices/core/stations'
import HalcyonIcon from './HalcyonIcon.vue'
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
    const kind = { discharging: 'warm', charging: 'green', idle: '' }[runs]
    return {
      st,
      card,
      live,
      kind,
      name: names[i],
      word: kind === 'warm' && card.tone === 'ok' ? tr`Від батареї` : card.word,
      soc: card.value,
      power: !s ? null : kind === 'green' ? { v: `+${s.inTotal} W`, k: tr`Вхід` } : { v: `${s.outTotal} W`, k: tr`Вихід` },
      // The power is said above: the note begins after it.
      sub: [card.rest, live && (st.state.value === 'connected' ? 'Bluetooth' : tr`з хмари`)].filter(Boolean).join(' · '),
    }
  })
})
</script>

<template>
  <section class="card" aria-labelledby="dev-h">
    <div class="head">
      <h2 id="dev-h">{{ tr`Станції і пристрої` }}</h2>
      <span v-if="tiles.length" class="side">{{ tr`${tiles.filter((t) => t.live).length} з ${tiles.length} на зв’язку` }}</span>
    </div>
    <div class="tiles">
      <a v-for="(t, i) in tiles" :key="i" class="tile" :class="t.kind" :href="t.card.href" @click="select(t.st)">
        <span class="top"><span class="ic"><HalcyonIcon name="station" :size="18" /></span><span class="word" :class="t.card.tone">{{ t.word }}</span></span>
        <span class="nums">
          <span><b>{{ t.soc }}</b><small>{{ tr`Заряд` }}</small></span>
          <span v-if="t.power"><b>{{ t.power.v }}</b><small>{{ t.power.k }}</small></span>
        </span>
        <span class="who"><b>{{ t.name }}</b><small>{{ t.sub }}</small></span>
        <span v-if="mode === 'detail'" class="more">
          <span v-for="(r, i) in t.card.details" :key="i"><small>{{ r.k }}</small><small>{{ r.v }}</small></span>
          <small v-if="t.card.tech" class="tech">{{ t.card.tech }}</small>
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
.tile > span { display: block; }
.tile b { font-size: 14px; font-weight: 620; overflow-wrap: anywhere; }
.tile small { display: block; font-size: 12px; color: var(--muted); }

/* Lit at the corner; the words are black or white, whichever reads on the colour. */
.warm { background: linear-gradient(135deg, var(--warn-lit), var(--warn-fill)); color: var(--on-warn); }
.green { background: linear-gradient(135deg, var(--ok-lit), var(--ok-fill)); color: var(--on-ok); }
.warm small, .green small { color: inherit; }

.tile .top { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 6px; }
.ic { display: grid; place-items: center; width: 36px; height: 36px; border-radius: 50%; background: color-mix(in srgb, currentColor 12%, transparent); }
.word { padding: 3px 9px; border-radius: 999px; background: var(--raised); font-size: 11px; font-weight: 600; }
.word.err { color: var(--err); }
.warm .word { background: var(--warn-lit); color: inherit; }
.green .word { background: var(--ok-lit); color: inherit; }
.tile .nums { display: flex; flex-wrap: wrap; gap: 4px 14px; }
.nums b { font-size: 17px; white-space: nowrap; }
.who small { margin-top: 1px; }
.more { padding-top: 8px; border-top: 1px solid color-mix(in srgb, currentColor 22%, transparent); }
.more > span { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0 8px; }
.tile .tech { overflow-wrap: anywhere; font-family: ui-monospace, Consolas, monospace; font-size: 11px; }

.dash { align-items: center; justify-content: center; gap: 6px; min-height: 118px; border: 1.5px dashed var(--line-3); background: transparent; text-align: center; }
.dash:hover { background: var(--surface-3); }
.tile .error { color: var(--err); }

/* A phone: still two in a row, and the status in the place of the icon there is no room for. */
@container (max-width: 361px) { .tile { flex-basis: 150px; } }
@container (min-width: 310px) and (max-width: 361px) { .ic { display: none; } }
</style>
