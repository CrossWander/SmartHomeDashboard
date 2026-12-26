<script setup lang="ts">
// «Енергія сьогодні»: what the station gave and took today, and how long the grid was off.
import { computed } from 'vue'
import { dailyEnergy } from '../../devices/core/history'
import { stationLabels, useStationInputs } from '../../devices/core/overview'
import { formatDuration } from '../../devices/core/runway'
import { useStation } from '../../devices/core/stations'
import { kwh, useMinute } from './shared'
import { tr } from '../../i18n/tr'

const st = useStation()
const { history } = st
const now = useMinute()
const today = computed(() => dailyEnergy(history.value, now.value)[0])
// Several stations: the figures are this one's, so it is named, as «Огляд» names them.
const inputs = useStationInputs()
const who = computed(() => {
  const list = inputs.value.map((x) => x.input)
  return list.length > 1 ? stationLabels(list)[inputs.value.findIndex((x) => x.st === st)] : null
})
</script>

<template>
  <section class="card en" aria-labelledby="en-h">
    <h2 id="en-h">{{ who ? tr`Енергія сьогодні · ${who}` : tr`Енергія сьогодні` }}</h2>
    <div class="stats">
      <div><div class="k">{{ tr`Віддала станція` }}</div><div class="v">{{ kwh(today.outKWh) }}</div><div class="n">{{ tr`приладам, що від неї живляться` }}</div></div>
      <div><div class="k">{{ tr`Прийняла` }}</div><div class="v">{{ kwh(today.inKWh) }}</div><div class="n">{{ tr`від мережі й сонця` }}</div></div>
      <div><div class="k">{{ tr`Без світла` }}</div><div class="v">{{ formatDuration(today.offMin) }}</div><div class="n">{{ tr`за даними станції` }}</div></div>
    </div>
    <p class="note">
      {{ tr`Пораховано за ${formatDuration(today.recordedMin)} — лише поки сайт був відкритий і станцію підключено.` }}
    </p>
  </section>
</template>
