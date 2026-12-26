<script setup lang="ts">
import { computed } from 'vue'
import { storedKWh } from '../devices/core/energy'
import { CAPACITY_WH } from '../devices/fossibot/energy'
import { attentionOf } from '../devices/core/health'
import { returnMoment } from '../devices/core/powerReturn'
import type { Settings, Status } from '../devices/fossibot/protocol'
import { num, tr } from '../i18n/tr'

// stale: the link is down — old numbers are not compared with the schedule time, as in the runway panel.
const props = defineProps<{ status: Status; settings: Settings | null; stale?: boolean }>()
const kwh = (soc: number) => num(storedKWh(soc, CAPACITY_WH), 2)
const low = computed(() => props.status.soc <= (props.settings?.dischargeLimit ?? 10) + 10)
// Amber whenever the header says "Потребує уваги": low charge, under an hour left, or short of the scheduled power return.
const warn = computed(() => attentionOf(props.status, props.settings, Date.now(), props.stale ? null : returnMoment(Date.now())) !== null)
const pct = computed(() => `${num(props.status.soc)} %`)
</script>

<template>
  <section class="card stack" :aria-label="tr`Заряд`">
    <div class="label">{{ tr`Заряд` }}</div>
    <div class="head"><span class="big">{{ pct }}</span><span class="kwh">{{ tr`${kwh(status.soc)} з ${kwh(100)} kWh` }}</span></div>
    <div class="bar" role="img" :aria-label="low ? tr`Заряд ${pct}, низький` : tr`Заряд ${pct}`">
      <div class="fill" :class="{ warn }" :style="{ width: `${status.soc}%` }"></div>
      <div v-if="settings" class="mark" :style="{ left: `${settings.dischargeLimit}%` }"></div>
    </div>
    <div v-if="settings" class="note">
      {{ tr`Позначка на ${settings.dischargeLimit} % — поріг розряду: на ньому станція сама вимкне розетки, щоб зберегти батарею.` }}
    </div>
    <template v-for="(e, i) in status.extra" :key="i">
      <div v-if="e !== null" class="row"><span class="muted">{{ tr`Додаткова батарея ${i + 1}` }}</span><b>{{ num(e) }} %</b></div>
    </template>
  </section>
</template>

<style scoped>
.stack { gap: 12px; }
.head { display: flex; flex-wrap: wrap; align-items: baseline; gap: 10px; }
.kwh { font-size: 15px; color: var(--text-2); }
.bar { position: relative; height: 12px; border-radius: 6px; background: var(--track); overflow: hidden; }
.fill { position: absolute; inset: 0 auto 0 0; background: var(--ok-fill); border-radius: 6px; }
.fill.warn { background: var(--warn-fill); }
.mark { position: absolute; top: 0; bottom: 0; width: 2px; background: var(--bg); }
.row { display: flex; justify-content: space-between; font-size: 14px; }
</style>
