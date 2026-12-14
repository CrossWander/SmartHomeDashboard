<script setup lang="ts">
// "Огляд дому" (mockup 1): is there power, what needs attention, the schedule, the devices — blocks the user can move.
// The scenarios are on the site's «Налаштування»: they are settings, not something to look over.
import BlockGrid from '../blocks/BlockGrid.vue'
import { useStation } from '../devices/core/stations'
import ConnectionBar from './ConnectionBar.vue'

defineProps<{ mode: 'simple' | 'detail' }>()
const { live } = useStation()
</script>

<template>
  <ConnectionBar v-if="!live" />
  <BlockGrid screen="home" :mode="mode" />
</template>
