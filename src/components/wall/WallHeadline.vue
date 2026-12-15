<script setup lang="ts">
// Is there power, in one line, green or amber.
import { useWall } from './useWall'

const { banner } = useWall()
</script>

<template>
  <h1 data-block="wallHeadline" :class="banner.tone">{{ banner.title }}</h1>
</template>

<style scoped>
h1 { font-size: clamp(28px, 6.5cqmin, 64px); font-weight: 800; line-height: 1.15; letter-spacing: -0.01em; }
.on { color: var(--ok); }
.off { color: var(--warn); }
</style>
