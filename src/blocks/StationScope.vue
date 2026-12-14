<script setup lang="ts">
// The cards inside show this station: useStation() looks here before the current one.
import { provide } from 'vue'
import type { Station } from '../devices/core/station'
import { STATION } from '../devices/core/stations'

const props = defineProps<{ station: Station }>()
provide(STATION, props.station)
</script>

<template>
  <slot />
</template>
