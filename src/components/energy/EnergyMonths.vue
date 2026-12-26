<script setup lang="ts">
// «По місяцях»: the days' totals the station keeps while it records, by month. None yet — nothing drawn.
import { computed } from 'vue'
import { parseTariff, tariff, zones } from '../../devices/core/cost'
import { loadDays, monthRows } from '../../devices/core/months'
import { useStation } from '../../devices/core/stations'
import { useMinute } from './shared'
import { tr } from '../../i18n/tr'

const { history, id } = useStation()
const now = useMinute()
// Read again as the history grows: the station keeps each day's totals while it records.
const months = computed(() =>
  history.value && id.value ? monthRows(loadDays(id.value), parseTariff(tariff.value), now.value, zones.value) : [],
)
const zoned = computed(() => zones.value.some((z) => z.from !== z.to && parseTariff(z.uah) !== null))
</script>

<template>
  <section v-if="months.length" class="card en" aria-labelledby="months-h">
    <h2 id="months-h">{{ tr`По місяцях` }}</h2>
    <div class="scroll">
      <table>
        <thead>
          <tr>
            <th scope="col">{{ tr`Місяць` }}</th><th scope="col">{{ tr`Віддала, kWh` }}</th><th scope="col">{{ tr`Прийняла, kWh` }}</th><th scope="col">{{ tr`Без світла` }}</th>
            <th v-if="parseTariff(tariff) !== null" scope="col">{{ tr`Зарядка` }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="m in months" :key="m.key">
            <th scope="row">{{ m.month }}<span>{{ m.days }}</span></th>
            <td>{{ m.out }}</td>
            <td>{{ m.in }}</td>
            <td>{{ m.off }}</td>
            <td v-if="parseTariff(tariff) !== null">{{ m.cost }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <p class="note">
      {{ tr`Лише поки сайт був відкритий і станцію підключено. Сайт зберігає підсумок кожного дня окремо від історії, тож місяці
      лишаються й після тижня.` }}
      <template v-if="parseTariff(tariff) !== null">{{ zoned ? tr`Зарядка — за нинішніми тарифами.` : tr`Зарядка — за нинішнім тарифом.` }}</template>
    </p>
  </section>
</template>

<style scoped>
/* Five columns of figures do not fit a narrow phone; there it scrolls sideways in its card, a cost on one line. */
.scroll { overflow-x: auto; }
@media (max-width: 389px) { .scroll td:last-child { white-space: nowrap; } }
</style>
