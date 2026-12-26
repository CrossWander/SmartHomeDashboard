<script setup lang="ts">
import { computed } from 'vue'
import { chargeEtaMin } from '../devices/core/energy'
import { CAPACITY_WH, acOutW } from '../devices/fossibot/energy'
import type { Settings, Status } from '../devices/fossibot/protocol'
import { formatDuration } from '../devices/core/runway'
import type { BatteryDraw } from '../devices/core/energy'
import { useDrawLines } from './useDrawLines'
import { tr } from '../i18n/tr'

// settings: optional; without them the charging card does not say how long charging takes.
// stale, draw, instant: for what the battery really gives, said as in «Потоки енергії».
const props = defineProps<{ status: Status; settings?: Settings | null; stale?: boolean; draw?: BatteryDraw | null; instant?: BatteryDraw | null }>()
const { drawLine, idleHint } = useDrawLines(props)
const usbW = computed(() => Math.round([...props.status.usbA, ...props.status.usbC].reduce((a, b) => a + b, 0)))
const acW = computed(() => acOutW(props.status))
const limit = computed(() => props.settings?.chargeLimit ?? 100)
// At 100 % still taking power: the BMS evens out the cells before it stops.
const balancing = computed(() => !!props.status.balancing && props.status.inTotal > 0)
// Grid on and battery at its limit: the input only feeds the appliances (pass-through).
const full = computed(() => props.status.gridHz > 0 && props.status.soc >= limit.value && !balancing.value)
// Charging now: the station's own estimate, else what actually goes into the battery
// (input minus the load it also feeds). Not charging: the AC charge power set on the station.
const eta = computed(() => {
  const s = props.status
  // No-break spaces: "1 год 6 хв" must not leave "хв" alone on the last line.
  if (s.inTotal && s.minutesToFull > 0) return formatDuration(s.minutesToFull).replace(/ /g, '\u00a0')
  if (!props.settings) return null
  const min = chargeEtaMin(s.soc, limit.value, s.inTotal ? s.inTotal - s.outTotal : props.settings.acChargeW, CAPACITY_WH)
  return min === null ? null : formatDuration(min).replace(/ /g, '\u00a0')
})
// Grid on, but the input all goes straight out to the appliances: the battery is not charging.
const passThrough = computed(() => {
  const s = props.status
  return !balancing.value && !full.value && !(s.inTotal && eta.value) && !!s.gridHz && s.inTotal <= s.outTotal
})
</script>

<template>
  <section class="card stack" :aria-label="tr`Віддає зараз`">
    <div class="label">{{ tr`Віддає зараз` }}</div>
    <div class="big">{{ status.outTotal }} W</div>
    <div class="rows">
      <div class="row" :class="{ off: !status.outputs.ac }"><span>{{ tr`Розетки 230 V` }}</span><b v-if="acW !== null">{{ acW }} W</b><span v-else>{{ status.outputs.ac ? tr`увімкнено` : tr`вимкнено` }}</span></div>
      <div class="row" :class="{ off: !status.outputs.usb }"><span>USB</span><b v-if="status.outputs.usb">{{ usbW }} W</b><span v-else>{{ tr`вимкнено` }}</span></div>
      <div class="row" :class="{ off: !status.outputs.dc }"><span>{{ tr`Вихід 12 V` }}</span><span>{{ status.outputs.dc ? tr`увімкнено` : tr`вимкнено` }}</span></div>
    </div>
    <p v-if="drawLine" class="draw">{{ drawLine }}</p>
    <p v-if="idleHint" class="hint">{{ idleHint }}</p>
  </section>

  <section class="card stack" :aria-label="tr`Заряджання`">
    <div class="label">{{ tr`Заряджання` }}</div>
    <div class="big" :class="{ muted: full || passThrough || !status.inTotal }">{{ full ? tr`не потрібне` : status.inTotal && !passThrough ? `${status.inTotal} W` : tr`немає` }}</div>
    <p v-if="balancing" class="text">{{ status.minutesToFull > 0 ? tr`Батарея повна — BMS вирівнює комірки, ще ~${formatDuration(status.minutesToFull)}.` : tr`Батарея повна — BMS вирівнює комірки.` }}</p>
    <p v-else-if="full" class="text">{{ limit < 100 ? tr`Мережа є — батарея заряджена до межі ${limit} %, прилади живляться від мережі.` : tr`Мережа є — батарея повна, прилади живляться від мережі.` }}</p>
    <p v-else-if="status.inTotal && eta" class="text">{{ tr`до ${limit} % приблизно за ${eta}` }}</p>
    <p v-else-if="passThrough" class="text">{{ tr`Мережа є, але батарея не заряджається — можливо, заряджання вимкнено.` }}</p>
    <p v-else-if="!status.inTotal" class="text">
      {{ status.dcIn ? tr`Мережі немає.` : tr`Мережі немає, сонячну панель не підключено.` }}
      <template v-if="eta && settings">{{
        settings.chargeLimit >= 100
          ? tr`Коли світло з’явиться, станція заряджатиметься до ${settings.acChargeW} W і буде повною приблизно за ${eta}.`
          : tr`Коли світло з’явиться, станція заряджатиметься до ${settings.acChargeW} W і дійде до ${settings.chargeLimit} % приблизно за ${eta}.`
      }}</template>
    </p>
    <p v-if="status.dcIn" class="text">{{ tr`Від сонця чи авто (DC) зараз ${status.dcIn} W.` }}</p>
  </section>
</template>

<style scoped>
.stack { gap: 12px; }
.text { margin: 0; font-size: 14px; color: var(--text-2); line-height: 1.5; }
.rows { display: flex; flex-direction: column; gap: 6px; font-size: 14px; }
.draw { margin: 0; font-size: 13px; color: var(--muted); line-height: 1.45; }
.hint { margin: 0; padding: 10px 12px; border-radius: 10px; background: var(--raised); border: 1px solid var(--line); font-size: 14px; line-height: 1.45; color: var(--text-2); }
.row { display: flex; justify-content: space-between; color: var(--text-2); }
.row b { color: var(--text); }
.row.off { color: var(--muted); }
</style>
