<script setup lang="ts">
// «За тиждень»: each day of the week the site recorded.
import { computed } from 'vue'
import { dailyEnergy } from '../../devices/core/history'
import { formatDuration } from '../../devices/core/runway'
import { useStation } from '../../devices/core/stations'
import { num, tr } from '../../i18n/tr'
import { dayName, useMinute } from './shared'

const { history } = useStation()
const now = useMinute()
const days = computed(() => dailyEnergy(history.value, now.value))
</script>

<template>
  <section class="card en" aria-labelledby="week-h">
    <h2 id="week-h">{{ tr`За тиждень` }}</h2>
    <table>
      <thead>
        <tr><th scope="col">{{ tr`День` }}</th><th scope="col">{{ tr`Віддала, kWh` }}</th><th scope="col">{{ tr`Прийняла, kWh` }}</th><th scope="col">{{ tr`Без світла` }}</th></tr>
      </thead>
      <tbody>
        <tr v-for="d in days" :key="d.day">
          <th scope="row">{{ dayName(d.day, now) }}<span>{{ d.recordedMin ? tr`записано ${formatDuration(d.recordedMin)}` : tr`немає даних` }}</span></th>
          <td>{{ d.recordedMin ? num(d.outKWh, 2) : '—' }}</td>
          <td>{{ d.recordedMin ? num(d.inKWh, 2) : '—' }}</td>
          <td>{{ d.recordedMin || d.offMin ? formatDuration(d.offMin) : '—' }}</td>
        </tr>
      </tbody>
    </table>
  </section>
</template>
