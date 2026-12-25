<script setup lang="ts">
// The block «Графік відключень»: how it is shown and how large is the user's choice, kept in the layout. With none — on the
// wall, and in «Класичний» — it is the site's own card, which is also «Як зараз» in full.
import type { Station } from '../../devices/core/station'
import ScheduleCard from '../ScheduleCard.vue'
import ScheduleView from './ScheduleView.vue'
import type { Size } from './types'

withDefaults(defineProps<{ stations: Station[]; askQueue?: boolean; show?: string; size?: Size }>(), { show: 'rows', size: 'full' })
</script>

<template>
  <ScheduleCard v-if="show === 'rows' && size === 'full'" :stations="stations" :ask-queue="askQueue" />
  <ScheduleView v-else :stations="stations" :ask-queue="askQueue" :show="show" :size="size" />
</template>
