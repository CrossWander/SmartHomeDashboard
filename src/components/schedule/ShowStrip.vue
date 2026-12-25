<script setup lang="ts">
// The day as one strip of light and now on it (mockup schedule-shows.png): the least room a day can take. No charge in the
// picture: the frame around it says it.
import { computed } from 'vue'
import { hourCells } from '../scheduleCompact'
import DayFrame from './DayFrame.vue'
import LightRow from './LightRow.vue'
import type { ShowProps } from './types'

const props = defineProps<ShowProps>()
const cells = computed(() => hourCells(props.day, props.now))
</script>

<template>
  <DayFrame v-bind="props" class="ribbon" :class="{ named: size !== 'compact' }">
    <LightRow :cells="cells" :now="now" />
  </DayFrame>
</template>

<style scoped>
.ribbon.named { --cell: 20px; }
</style>
