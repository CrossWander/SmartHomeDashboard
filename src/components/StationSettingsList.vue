<script setup lang="ts">
import type { Settings } from '../devices/fossibot/protocol'
import { formatDuration } from '../devices/core/runway'
import { tr } from '../i18n/tr'

defineProps<{ settings: Settings | null }>()

const LIGHT = { off: tr`вимк`, on: tr`увімк`, sos: 'SOS', flash: tr`мигання` } as const
const onOff = (v: boolean) => (v ? tr`увімк` : tr`вимк`)
const after = (min: number) => (min ? formatDuration(min) : tr`ніколи`)
</script>

<template>
  <!-- Rows as in the mockup's "Налаштування станції" card: name on the left, value in bold on the right. -->
  <div v-if="settings" class="rows">
    <div><span>{{ tr`Межа заряду` }}</span><b>{{ settings.chargeLimit }} %</b></div>
    <div><span>{{ tr`Поріг розряду` }}</span><b>{{ settings.dischargeLimit }} %</b></div>
    <div><span>{{ tr`Заряд від мережі` }}</span><b>{{ tr`${settings.acChargeW} W (рівень ${settings.acChargeLevel})` }}</b></div>
    <div><span>{{ tr`Тихий заряд · звук кнопок` }}</span><b>{{ onOff(settings.silentCharge) }} · {{ onOff(settings.keySound) }}</b></div>
    <div><span>{{ tr`Лампа` }}</span><b>{{ LIGHT[settings.lightMode] }}</b></div>
    <!-- The station's own timers: why the sockets or the whole station went off by themselves. -->
    <div><span>{{ tr`Вимикаються без навантаження: розетки · 12\u00a0V · USB` }}</span><b>{{ after(settings.offAfterMin.ac) }} · {{ after(settings.offAfterMin.dc) }} · {{ after(settings.offAfterMin.usb) }}</b></div>
    <div><span>{{ tr`Станція вимикається сама без використання` }}</span><b>{{ settings.sleepAfterMin ? tr`через ${after(settings.sleepAfterMin)}` : tr`ніколи` }}</b></div>
    <div><span>{{ tr`Розетки вмикаються самі, коли є світло` }}</span><b>{{ settings.acOnWithGrid ? tr`так` : tr`ні` }}</b></div>
  </div>
  <p v-else class="muted">{{ tr`Налаштування з’являться після підключення.` }}</p>
</template>

<style scoped>
.rows { font-size: 14px; }
.rows div { display: flex; justify-content: space-between; gap: 8px; padding: 8px 0; border-bottom: 1px solid var(--line); }
.rows div:last-child { border-bottom: 0; }
.rows span { color: var(--text-2); }
.rows b { white-space: nowrap; }
p { margin: 0; font-size: 14px; }
</style>
