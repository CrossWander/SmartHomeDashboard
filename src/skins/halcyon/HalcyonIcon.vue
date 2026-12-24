<script setup lang="ts">
// One line icon, in the colour of the text round it. Drawn beside words that say the same, so hidden from a screen reader.
import { HALCYON_ICONS } from './icons'

withDefaults(defineProps<{ name: keyof typeof HALCYON_ICONS; size?: number }>(), { size: 20 })
</script>

<template>
  <svg :width="size" :height="size" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" v-html="HALCYON_ICONS[name]" />
</template>

<style scoped>
svg { display: block; flex: none; }
</style>
