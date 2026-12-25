<script setup lang="ts">
import type { Settings } from '../devices/fossibot/protocol'
import { formatDuration } from '../devices/core/runway'

defineProps<{ settings: Settings | null }>()

const LIGHT = { off: 'вимк', on: 'увімк', sos: 'SOS', flash: 'мигання' } as const
const onOff = (v: boolean) => (v ? 'увімк' : 'вимк')
const after = (min: number) => (min ? formatDuration(min) : 'ніколи')
</script>

<template>
  <!-- Rows as in the mockup's "Налаштування станції" card: name on the left, value in bold on the right. -->
  <div v-if="settings" class="rows">
    <div><span>Межа заряду</span><b>{{ settings.chargeLimit }} %</b></div>
    <div><span>Поріг розряду</span><b>{{ settings.dischargeLimit }} %</b></div>
    <div><span>Заряд від мережі</span><b>{{ settings.acChargeW }} W (рівень {{ settings.acChargeLevel }})</b></div>
    <div><span>Тихий заряд · звук кнопок</span><b>{{ onOff(settings.silentCharge) }} · {{ onOff(settings.keySound) }}</b></div>
    <div><span>Лампа</span><b>{{ LIGHT[settings.lightMode] }}</b></div>
    <!-- The station's own timers: why the sockets or the whole station went off by themselves. -->
    <div><span>Вимикаються без навантаження: розетки · 12&nbsp;V · USB</span><b>{{ after(settings.offAfterMin.ac) }} · {{ after(settings.offAfterMin.dc) }} · {{ after(settings.offAfterMin.usb) }}</b></div>
    <div><span>Станція вимикається сама без використання</span><b>{{ settings.sleepAfterMin ? `через ${after(settings.sleepAfterMin)}` : 'ніколи' }}</b></div>
    <div><span>Розетки вмикаються самі, коли є світло</span><b>{{ settings.acOnWithGrid ? 'так' : 'ні' }}</b></div>
  </div>
  <p v-else class="muted">Налаштування з’являться після підключення.</p>
</template>

<style scoped>
.rows { font-size: 14px; }
.rows div { display: flex; justify-content: space-between; gap: 8px; padding: 8px 0; border-bottom: 1px solid var(--line); }
.rows div:last-child { border-bottom: 0; }
.rows span { color: var(--text-2); }
.rows b { white-space: nowrap; }
p { margin: 0; font-size: 14px; }
</style>
