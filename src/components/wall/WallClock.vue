<script setup lang="ts">
// The wall's clock and date, to be read from across the room.
import { clock } from '../../devices/core/runway'
import { useWall } from './useWall'
import { locale } from '../../i18n/lang'

const { now } = useWall()
const DATE = new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long' })
</script>

<template>
  <div class="time" data-block="wallClock">
    {{ clock(new Date(now)) }}
    <span>{{ DATE.format(now) }}</span>
  </div>
</template>

<style scoped>
/* cqmin: the size of the block's container — the whole screen on today's wall, the block on a wall laid out freely. */
.time { font: 700 clamp(32px, 8cqmin, 80px) / 1 var(--display); }
.time span { display: block; margin-top: 8px; font: 500 clamp(14px, 2.4cqmin, 22px) 'Inter Variable', sans-serif; color: var(--muted); }
</style>
