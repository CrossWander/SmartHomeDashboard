<script setup lang="ts">
// What the stations give and take, and when the power is due back; with no reading yet, the banner's words.
import { dayClock } from '../../devices/core/runway'
import { useWall } from './useWall'

const { input, home, banner, many, live } = useWall()
</script>

<template>
  <p v-if="many && home.stats" class="flow" data-block="wallFlow">
    Віддають {{ home.stats.useW }} W · отримують {{ home.stats.inW }} W
    <template v-if="banner.tone === 'off' && input.returnAt"> · світло за графіком ~{{ dayClock(input.returnAt, input.now) }}</template>
  </p>
  <p v-else-if="!many && live" class="flow" data-block="wallFlow">
    Віддає {{ live.outTotal }} W · отримує {{ live.inTotal }} W
    <template v-if="banner.tone === 'off' && input.returnAt"> · світло за графіком ~{{ dayClock(input.returnAt, input.now) }}</template>
  </p>
  <p v-else-if="!many" class="flow" data-block="wallFlow">{{ banner.text }}</p>
</template>

<style scoped>
.flow { margin: 0; font-size: clamp(16px, 3cqmin, 30px); color: var(--text-2); line-height: 1.4; }
</style>
