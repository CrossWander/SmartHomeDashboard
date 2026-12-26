<script setup lang="ts">
// The week against the schedule, kept a day at a time; shown once a day before today is kept.
import { computed } from 'vue'
import { factWeek, loadFactDays } from '../../devices/core/actual'
import { tr } from '../../i18n/tr'

const props = defineProps<{ now: number }>()
const week = computed(() => factWeek(loadFactDays(), props.now))
const shown = computed(() => week.value.rows.some((r) => !r.today))
</script>

<template>
  <div v-if="shown" class="week">
    <p>{{ week.line }}</p>
    <table>
      <thead>
        <tr><th scope="col">{{ tr`День` }}</th><th scope="col">{{ tr`За графіком` }}</th><th scope="col">{{ tr`Фактично` }}</th><th scope="col">{{ tr`Різниця` }}</th></tr>
      </thead>
      <tbody>
        <tr v-for="r in week.rows" :key="r.key">
          <th scope="row">{{ r.day }}<span v-if="r.outside" class="outside">{{ r.outside }}</span><span v-if="r.unknown">{{ r.unknown }}</span></th>
          <td>{{ r.plan }}</td>
          <td>{{ r.fact }}</td>
          <td>{{ r.diff }}</td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<style scoped>
.week p { margin: 0 0 8px; font-size: 15px; line-height: 1.5; color: var(--text-2); }
.week table { width: 100%; max-width: 640px; border-collapse: collapse; font-size: 14px; }
.week th, .week td { padding: 8px; text-align: right; border-top: 1px solid var(--line); white-space: nowrap; }
.week thead th { border-top: 0; padding-top: 0; font-size: 12px; font-weight: 600; color: var(--muted); }
.week th:first-child { text-align: left; padding-left: 0; }
.week td:last-child, .week th:last-child { padding-right: 0; }
.week tbody th { font-weight: 600; }
.week tbody th span { display: block; font-size: 12px; font-weight: 400; color: var(--muted); }
.week tbody th span.outside { color: var(--warn); }
@media (max-width: 600px) { .week th, .week td { padding: 8px 4px; font-size: 13px; white-space: normal; } }
/* A narrow card on a wide page (ScheduleView is a container, the site's own card is not). */
@container (max-width: 480px) { .week th, .week td { padding: 8px 4px; font-size: 13px; white-space: normal; } }
</style>
