<script setup lang="ts">
// The light by the schedule, a cell an hour, in two halves where it goes or comes at the half hour. The hours gone are paler.
import type { HourCell } from '../scheduleCompact'

defineProps<{ cells: HourCell[]; now: number }>()
</script>

<template>
  <div class="cells">
    <i v-for="c in cells" :key="c.t" class="light" :class="{ past: c.t + 3_600_000 <= now, a: !c.light[0], b: !c.light[1] }" :title="c.title" />
  </div>
</template>

<style scoped>
.cells { grid-column: 1 / -1; display: grid; grid-template-columns: subgrid; }
.light {
  --a: var(--ok-fill); --b: var(--ok-fill); --p: 90%; height: var(--cell, 14px); margin: 0 1px; border-radius: 3px;
  background: linear-gradient(90deg, color-mix(in srgb, var(--a) var(--p), transparent) 50%, color-mix(in srgb, var(--b) var(--p), transparent) 50%);
}
.a { --a: var(--warn-fill); }
.b { --b: var(--warn-fill); }
.past { --p: 40%; }
@container (min-width: 560px) { .light { height: var(--cell, 16px); margin: 0 1.5px; border-radius: 4px; } }
</style>
