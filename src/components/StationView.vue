<script setup lang="ts">
// The station tab: its blocks, or until the first reading the empty state that says what the link is doing.
import { computed } from 'vue'
import BlockGrid from '../blocks/BlockGrid.vue'
import { useStation } from '../devices/core/stations'
import ConnectionLog from './ConnectionLog.vue'
import { tr } from '../i18n/tr'

defineProps<{ mode: 'simple' | 'detail' }>()
const { state, status, rejected, bytesIn } = useStation()
const waiting = computed(() => state.value === 'connected' || state.value === 'reconnecting')
</script>

<template>
  <!-- Layout of the mockups "2 · Пристрій — простий режим" and "3 · Пристрій — детальний режим", now the default blocks. -->
  <BlockGrid v-if="status" :screen="mode === 'simple' ? 'station' : 'stationDetail'" :mode="mode" :class="mode" />

  <section v-else class="card empty">
    <div class="big muted">— %</div>
    <template v-if="waiting">
      <p>{{ state === 'reconnecting' ? tr`Підключаюсь до станції, чекаю перші дані…` : tr`Станцію підключено, чекаю перші дані…` }}</p>
      <p class="note">{{ tr`Отримано ${bytesIn} байт · відкинуто кадрів: ${rejected}` }}</p>
      <p v-if="bytesIn >= 336" class="note warn">
        {{ tr`Дані надходять, але не розпізнаються — можливо, у станції інша версія протоколу. Надішліть розробнику ці два числа.` }}
      </p>
    </template>
    <p v-else class="muted">{{ tr`Підключіть станцію, щоб побачити заряд і до котрої години його вистачить.` }}</p>
    <ConnectionLog :open="waiting" />
  </section>
</template>

<style scoped>
/* The gaps of the mockups: 20 between the simple page's cards, 18 on the detailed one. */
.simple { --blocks-gap: 20px; }
.detail { --blocks-gap: 18px; }
.empty p { margin: 12px 0 0; }
.warn { color: var(--warn); }
</style>
