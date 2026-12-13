<script setup lang="ts">
// Props: status — the latest decoded status; settings — the settings block, null until the first one arrives;
// stale — the link is down, so the schedule time is not compared with old numbers;
// draw — what the battery really gives over the last 30 minutes, when it is counted; asOf — when the numbers were read.
import { computed } from 'vue'
import { storedKWh, type BatteryDraw } from '../devices/core/energy'
import { CAPACITY_WH } from '../devices/fossibot/energy'
import { attentionOf } from '../devices/core/health'
import { returnMoment } from '../devices/core/powerReturn'
import type { Settings, Status } from '../devices/fossibot/protocol'
import { formatDuration, headline, runwayOf } from '../devices/core/runway'

const props = defineProps<{ status: Status; settings: Settings | null; stale?: boolean; draw?: BatteryDraw | null; asOf?: number | null }>()

type Tile = { label: string; value: string; sub: string; warn?: boolean }

const LONG = 48 * 60
const dec = (v: number, digits: number) => v.toFixed(digits).replace('.', ',')
const trim = (v: number) => String(Math.round(v * 10) / 10).replace('.', ',')

const remain = computed<Tile>(() => {
  const now = props.asOf ?? Date.now() // old numbers: their time left runs from when they were read
  const r = runwayOf(props.status, now)
  const h = headline(r, now)
  if (r.kind === 'idle' || !h) return { label: 'Залишок часу', value: '—', sub: 'не розряджається' }
  const charging = r.kind === 'charging'
  const min = charging ? r.minutesToFull : r.minutesLeft
  const limit = charging ? (props.settings?.chargeLimit ?? 100) : (props.settings?.dischargeLimit ?? 10)
  // headline gives "15:20" or "завтра 09:40", and "понад 2 доби" past two days.
  return {
    label: charging ? (limit < 100 ? 'До межі заряду' : 'До повного заряду') : 'Залишок часу',
    value: formatDuration(min),
    sub: `${min > LONG ? h.value : `до ${h.value}`} · ${charging ? 'ціль' : 'поріг'} ${trim(limit)} %`,
  }
})

const outSub = computed(() => {
  const s = props.status
  const usbW = [...s.usbA, ...s.usbC].reduce((a, b) => a + b, 0)
  const usb = `USB ${trim(usbW)}`
  const ac = s.outputs.ac ? `AC ${s.acOutW}` : 'AC вимк.'
  if (!s.outputs.dc) return [ac, usb].join(' · ')
  // 12 V has no reading of its own: what is left past the sockets and USB.
  const dc = Math.max(0, Math.round(s.outTotal - usbW - (s.outputs.ac ? s.acOutW : 0)))
  return [...(s.outputs.ac ? [ac] : []), `12 V ≈${dc}`, usb].join(' · ')
})

const tiles = computed<Tile[]>(() => {
  const s = props.status
  return [
    { label: 'Заряд', value: `${trim(s.soc)} %`, sub: `${dec(storedKWh(s.soc, CAPACITY_WH), 2)} / ${dec(CAPACITY_WH / 1000, 2)} kWh`, warn: attentionOf(s, props.settings, Date.now(), props.stale ? null : returnMoment(Date.now())) !== null },
    remain.value,
    { label: 'Вхід', value: `${s.inTotal} W`, sub: `AC ${s.acIn} · DC ${s.dcIn}` },
    { label: 'Вихід', value: `${s.outTotal} W`, sub: outSub.value },
    s.outputs.ac
      ? { label: 'AC-вихід', value: `${dec(s.acOutV, 1)} V`, sub: `${dec(s.acOutHz, 1)} Hz` }
      : { label: 'AC-вихід', value: 'вимк.', sub: 'розетки вимкнено' },
    // The mockup's "Власне споживання" has no register: it is counted from the charge, and only without the grid,
    // so during an outage it takes the grid tile, which would only say «немає».
    s.gridHz > 0
      ? { label: 'Мережа', value: `${dec(s.gridV, 1)} V`, sub: `${dec(s.gridHz, 1)} Hz` }
      : props.draw && !props.stale
        ? { label: 'Власне споживання', value: `~${props.draw.lossW} W`, sub: `з батареї ~${props.draw.fromBatteryW} W` }
        : { label: 'Мережа', value: 'немає', sub: 'світла немає' },
  ]
})
</script>

<template>
  <div class="tiles">
    <div v-for="t in tiles" :key="t.label" class="tile">
      <div class="t-label">{{ t.label }}</div>
      <div class="t-value" :class="{ warn: t.warn }">{{ t.value }}</div>
      <div class="t-sub">{{ t.sub }}</div>
    </div>
  </div>
</template>

<style scoped>
/* Hairlines between tiles: each tile draws its own left and top line; the outer edge clips them off the first row and column. */
/* 6 in a row as in the mockup, 3 or 2 on narrower screens: rows are always full. */
.tiles { display: grid; grid-template-columns: repeat(2, 1fr); border: 1px solid var(--line); border-radius: 16px; background: var(--surface); overflow: hidden; }
.tile { min-width: 0; padding: 14px 16px; margin: -1px 0 0 -1px; border-left: 1px solid var(--line); border-top: 1px solid var(--line); }
.t-label, .t-sub { font-size: 12px; color: var(--muted); }
.t-value { font-family: var(--display); font-size: 22px; font-weight: 700; }
.t-value.warn { color: var(--warn); }
@media (min-width: 600px) { .tiles { grid-template-columns: repeat(3, 1fr); } }
@media (min-width: 1070px) { .tiles { grid-template-columns: repeat(6, 1fr); } }
</style>
