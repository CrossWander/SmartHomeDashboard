<script setup lang="ts">
// «Батарея»: the full cycles the site counted, and the capacity the station reports, compared with its first record.
import { computed } from 'vue'
import { capacityLog, capacityTile } from '../../devices/core/capacity'
import { useStation } from '../../devices/core/stations'
import { num, tr } from '../../i18n/tr'
import { dayName, kwh, useMinute } from './shared'

const { driver, wear, id } = useStation()
const now = useMinute()
// Read again every minute: the station records it while connected, a page open meanwhile sees the day's value.
const capacity = computed(() => (now.value && id.value ? capacityTile(capacityLog(id.value)) : null))
const cycles = computed(() => wear.value && num(wear.value.pct / 100, wear.value.pct < 1000 ? 2 : 1))
</script>

<template>
  <section v-if="wear" class="card en" aria-labelledby="bat-h">
    <h2 id="bat-h">{{ tr`Батарея` }}</h2>
    <div class="stats" :class="{ four: capacity }">
      <div v-if="capacity"><div class="k">{{ tr`Ємність` }}</div><div class="v">{{ capacity.v }}</div><div class="n">{{ capacity.n }}</div></div>
      <div><div class="k">{{ tr`Повних циклів` }}</div><div class="v">{{ cycles }}</div><div class="n">{{ tr`≈ ${kwh(((wear.pct / 100) * driver.capacityWh) / 1000)} віддала батарея` }}</div></div>
      <div><div class="k">{{ tr`Рахується з` }}</div><div class="v">{{ dayName(wear.since, now) }}</div><div class="n">{{ tr`перший запис станції на цьому пристрої` }}</div></div>
      <div><div class="k">{{ tr`Ресурс LiFePO4` }}</div><div class="v">2500–3500</div><div class="n">{{ tr`циклів до 80 % ємності, за даними FOSSiBOT` }}</div></div>
    </div>
    <p class="note">
      {{ tr`Станція сама циклів не рахує. Сайт складає, скільки заряду віддала батарея; поки сайт закритий, видно лише різницю до
      і після, тож насправді циклів може бути трохи більше.` }}
      <template v-if="capacity">{{ tr`Ємність рахує сама станція; сайт записує її раз на день і порівнює з першим записом.` }}</template>
    </p>
  </section>
</template>
