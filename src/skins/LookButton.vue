<script setup lang="ts">
// «Тема» in a top bar. The panel it opens (LookPanel.vue) is App's: another skin brings another bar, the panel stays.
import { togglePanel } from './LookPanel.vue'
import { tr } from '../i18n/tr'
</script>

<template>
  <button type="button" class="look-button" :aria-label="tr`Тема`" :title="tr`Тема`" popovertarget="look" @click="togglePanel">
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M12 3a9 9 0 1 0 0 18c1.4 0 2-1 2-2 0-1.3-1-1.6-1-2.8 0-1 .8-1.7 1.8-1.7H17a4 4 0 0 0 4-4C21 6.3 17 3 12 3Z" /><path d="M7.5 12h.01M9.5 7.5h.01M14.5 7.5h.01" stroke-width="2.6" />
    </svg>
  </button>
</template>

<style scoped>
.look-button { anchor-name: --look; }
</style>
