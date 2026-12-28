<script lang="ts">
// What each register is, as far as the site knows; «Запис регістрів» counts them.
import { tr } from '../i18n/tr'
export const STATUS_NAMES: Record<number, string> = {
  2: tr`рівень заряду від мережі`, 3: 'acIn', 4: 'dcIn', 6: 'inTotal', 15: 'lampW ×0.1', 18: 'acOutV ×0.1', 19: 'acOutHz ×0.1',
  20: tr`acOutW розетки`, 21: 'gridV ×0.1', 22: 'gridHz ×0.01', 30: 'usbA[0] ×0.1', 31: 'usbA[1] ×0.1',
  34: 'usbC[0] ×0.1', 35: 'usbC[1] ×0.1', 36: 'usbC[2] ×0.1', 37: 'usbC[3] ×0.1', 39: 'outTotal',
  41: tr`outputs: біти 9 USB, 10 DC, 11 AC, 12 лампа`, 43: 'faults', 44: 'faults', 45: 'faults', 46: 'faults',
  47: tr`faults · ключі BMS`, 48: tr`faults · заряд/розряд`, 50: 'faults', 51: 'faults', 53: 'extra[0] ÷10−1',
  54: 'fullAh ×0.1', 55: 'extra[1] ÷10−1', 56: 'soc ×0.1', 58: 'minutesToFull', 59: 'minutesLeft',
}
export const SETTINGS_NAMES: Record<number, string> = {
  13: 'acChargeLevel 1–5', 27: 'lightMode', 40: tr`battery: тип · Ah`, 47: tr`firmware: інвертор`, 48: 'firmware: BMS',
  49: tr`firmware: сонячний вхід`, 50: tr`firmware: панель`, 51: tr`firmware: зв’язок`, 56: 'keySound', 57: 'silentCharge',
  59: 'offAfterMin.usb', 60: 'offAfterMin.ac', 61: 'offAfterMin.dc', 66: 'dischargeLimit ×0.1', 67: 'chargeLimit ×0.1',
  68: 'sleepAfterMin', 70: 'acOnWithGrid',
}
</script>

<script setup lang="ts">
defineProps<{ status: number[] | null; settings: number[] | null; rejected: number }>()

const hex = (v: number) => `0x${v.toString(16).toUpperCase().padStart(4, '0')}`
</script>

<template>
  <details class="card">
    <summary>{{ tr`Сирі регістри (80 статусу + 80 налаштувань)` }}</summary>
    <p class="note">{{ tr`Відкинуто кадрів із поганою контрольною сумою: ${rejected}` }}</p>
    <div class="grid">
      <table v-for="(t, i) in [{ title: tr`Статус · функція 04`, regs: status, names: STATUS_NAMES }, { title: tr`Налаштування · функція 03`, regs: settings, names: SETTINGS_NAMES }]" :key="i">
        <caption>{{ t.title }}</caption>
        <thead><tr><th>{{ tr`№` }}</th><th>dec</th><th>hex</th><th>{{ tr`поле` }}</th></tr></thead>
        <tbody v-if="t.regs">
          <tr v-for="(v, i) in t.regs" :key="i" :class="{ named: t.names[i] }">
            <td>{{ i }}</td><td>{{ v }}</td><td>{{ hex(v) }}</td><td>{{ t.names[i] ?? '' }}</td>
          </tr>
        </tbody>
        <tbody v-else><tr><td colspan="4" class="muted">{{ tr`ще немає даних` }}</td></tr></tbody>
      </table>
    </div>
  </details>
</template>

<style scoped>
summary { cursor: pointer; font-weight: 600; min-height: 28px; }
table { width: 100%; border-collapse: collapse; font-size: 13px; font-family: ui-monospace, Consolas, monospace; }
caption { text-align: left; font: 600 14px system-ui, sans-serif; padding: 8px 0; }
th, td { text-align: left; padding: 3px 8px; border-bottom: 1px solid var(--line); }
th { color: var(--muted); font-weight: 500; }
tr:not(.named) td { color: var(--muted); }
/* The global .grid's 300 px columns are wider than a phone's card: there a table takes the card's width, with less padding below 360. */
.grid { grid-template-columns: repeat(auto-fit, minmax(min(300px, 100%), 1fr)); }
@media (max-width: 359px) { th, td { padding: 3px 4px; } }
</style>
