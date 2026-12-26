<script setup lang="ts">
// What stands in a block: its card as the skin draws it, for the station it is set to. Where there is nothing to say
// there is nothing here at all, not even a space: the grid asks :empty.
import { computed } from 'vue'
import { stationLabels, useStationInputs } from '../devices/core/overview'
import { useStations } from '../devices/core/stations'
import { activeSkin, blockView } from '../skins/skins'
import type { Placed, Screen } from './layout'
import { BLOCKS } from './registry'
import StationScope from './StationScope.vue'
import { tr } from '../i18n/tr'

const props = defineProps<{ p: Placed; screen: Screen; mode: 'simple' | 'detail' }>()
const { list, current } = useStations()
const inputs = useStationInputs()

const def = computed(() => BLOCKS[props.p.block])
const view = computed(() => blockView(activeSkin.value, props.p.block, props.p)!)
// Only on Огляд a block may name a station; the station page shows its own.
const home = computed(() => props.screen === 'home')
const st = computed(() => {
  if (!def.value.station) return null
  return home.value && props.p.station ? (list.value.find((s) => s.id.value === props.p.station) ?? null) : current.value
})
const name = computed(() => stationLabels(inputs.value.map((x) => x.input))[inputs.value.findIndex((x) => x.st === st.value)])
// The new visitor: a card of the station there is not yet has nothing to say on Огляд.
const nobody = computed(() => home.value && inputs.value.every((x) => x.input.blank))
const card = computed(() => ({ ...def.value.props?.({ mode: props.mode, stations: inputs.value.map((x) => x.st) }), ...view.value.choice }))
</script>

<template>
  <template v-if="def.station">
    <StationScope v-if="st && !nobody" :station="st">
      <p v-if="home && inputs.length > 1" class="who">{{ name }}</p>
      <section v-if="def.needsReading && !st.status.value" class="card nodata">
        <p>{{ tr`${name}: немає даних` }}</p>
      </section>
      <component :is="view.component" v-else v-bind="card" />
    </StationScope>
  </template>
  <component :is="view.component" v-else v-bind="card" />
</template>

<style scoped>
.who { margin: 0 0 6px; font-size: 13px; font-weight: 600; color: var(--muted); }
.nodata p { margin: 0; color: var(--text-2); }
</style>
