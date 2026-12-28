<script setup lang="ts">
// «Виходи»: each output of the station and its lamp — on or off, and what it gives; and what the station takes itself.
// Only shown: nothing here is a switch.
import { computed, reactive, type Ref } from 'vue'
import { learned, ownSamples, sampleOf } from '../devices/core/ownDraw'
import { useStation } from '../devices/core/stations'
import { dcOutW, IDLE_W } from '../devices/fossibot/energy'
import { flowOf } from '../devices/fossibot/flow'
import type { Status } from '../devices/fossibot/protocol'
import HalcyonIcon from '../skins/halcyon/HalcyonIcon.vue'
import { useRunway } from './useRunway'
import { tr } from '../i18n/tr'

const { status, settings, lastUpdate, live, driver } = useStation()
const { sub } = useRunway(reactive({ status: status as Ref<Status>, stale: computed(() => !live.value), asOf: lastUpdate }))

const LAMP = { off: '', on: '', sos: 'SOS', flash: tr`мигання` } as const
const rows = computed(() => {
  const s = status.value!
  const [ac, usb, dc] = flowOf(s).outputs
  return [
    { ...ac, icon: 'plug', watts: ac.text, how: '' },
    { ...usb, icon: 'usb', watts: usb.text, how: '' },
    { ...dc, icon: null, watts: `≈ ${dcOutW(s)} W`, how: '' },
    { label: tr`Лампа`, on: s.outputs.light, icon: 'bulb', watts: `${s.lampW} W`, how: LAMP[settings.value?.lightMode ?? 'on'] },
  ] as const
})

// The station measures none of its parts, only the current of its battery. IDLE_W goes always; the sockets' inverter is
// what it takes now over what the site learned it takes without them; the rest is the converters. The screen: 0.15 A lit
// and dark alike, in steps of 0.01 A ≈ 0.5 W (live 2026-12-28); the radios and the boards nothing tells apart.
// Not told on the grid: sampleOf gives none.
const own = computed(() => {
  const w = sampleOf(status.value!, driver.capacityWh)
  if (w === null) return null
  const { ac, usb, dc } = status.value!.outputs
  const conv = usb || dc
  const seen = learned(ownSamples(driver.id, false).value)
  // Without the inverter: all of it, the idle draw, or what was learned; null while that is not known.
  const rest = !ac ? w : !conv ? Math.min(w, IDLE_W) : seen !== null && seen < w ? seen : null
  const base = ac || conv ? Math.min(rest ?? w, IDLE_W) : w
  const parts: { name: string; w: number | null; why: string }[] = []
  if (ac) parts.push({ name: tr`інвертор розеток`, w: rest === null ? null : w - rest || null, why: tr`робить 230 V із батареї; бере своє, поки розетки ввімкнені, навіть порожні` })
  if (conv && (rest === null || rest > base)) parts.push({ name: tr`перетворювачі USB і 12 V`, w: rest === null ? null : rest - base, why: tr`втрати на тепло: що більше беруть прилади, то вони більші; сюди ж вентилятор` })
  parts.push({ name: tr`плати, екран, Wi-Fi і Bluetooth`, w: base, why: tr`керування, захист батареї й зв’язок: працюють завжди, навіть без приладів; екран бере до 0,5 W` })
  return { w, parts }
})
</script>

<template>
  <section v-if="status" class="card" aria-labelledby="ports-h">
    <div class="head"><h2 id="ports-h">{{ tr`Виходи` }}</h2><span class="side"><HalcyonIcon name="lock" :size="13" />{{ tr`лише читання` }}</span></div>
    <ul>
      <li v-for="(r, i) in rows" :key="i" :class="{ on: r.on && live }">
        <span class="ic" aria-hidden="true"><HalcyonIcon v-if="r.icon" :name="r.icon" :size="18" /><template v-else>12V</template></span>
        <span class="what"><b>{{ r.label }}</b><span class="state">{{ r.on ? [tr`увімкнено`, r.how].filter(Boolean).join(' · ') : tr`вимкнено` }}</span></span>
        <b class="watts">{{ r.on ? r.watts : '—' }}</b>
      </li>
    </ul>
    <div v-if="own" class="own" :class="{ on: live }">
      <span class="ic" aria-hidden="true"><HalcyonIcon name="station" :size="18" /></span>
      <span class="what"><b>{{ tr`Сама станція` }}</b><span class="note">{{ tr`витрачає на себе, приладам це не йде` }}</span></span>
      <b class="watts">~{{ own.w }} W</b>
      <div v-for="(p, i) in own.parts" :key="i" class="part"><span>{{ p.name }}</span><span v-if="p.w !== null">~{{ p.w }} W</span><span class="note">{{ p.why }}</span></div>
    </div>
    <p v-if="sub.lost" class="lost">{{ sub.text }}</p>
    <p>{{ tr`Сайт лише дивиться на станцію: вмикати й вимикати — кнопками на самій станції.` }}</p>
  </section>
</template>

<style scoped>
.card { container-type: inline-size; display: flex; flex-direction: column; gap: 10px; padding: 20px; }
.head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 4px 10px; }
h2 { font-size: 17px; font-weight: 620; }
.side { display: inline-flex; align-items: center; gap: 5px; font-size: 13px; color: var(--muted); }
ul { display: grid; gap: 0 32px; margin: 0; padding: 0; list-style: none; }
li, .own { display: grid; grid-template-columns: 40px minmax(0, 1fr) auto; gap: 12px; align-items: center; padding: 9px 0; }
.own { row-gap: 10px; padding-top: 14px; border-top: 1px solid var(--line); }
.ic { display: grid; place-items: center; width: 40px; height: 40px; border-radius: 50%; background: var(--surface-3); color: var(--muted); font-size: 12px; font-weight: 700; }
.on .ic { background: color-mix(in srgb, var(--warn-fill) 14%, transparent); color: var(--warn); }
.what b { display: block; font-size: 14px; font-weight: 600; }
.state, .note { font-size: 12px; color: var(--muted); }
.note { display: block; line-height: 1.45; text-wrap: pretty; }
.part { grid-column: 2 / -1; display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 1px 16px; font-size: 13px; line-height: 1.45; }
.part .note { grid-column: 1 / -1; }
.on .state { color: var(--ok); }
.watts { font-size: 15px; font-weight: 620; color: var(--muted); white-space: nowrap; }
.on .watts { color: var(--text); }
p { margin: 0; font-size: 12px; line-height: 1.45; color: var(--muted); }
.lost { font-size: 13px; color: var(--warn); }
@container (min-width: 520px) { ul { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@container (min-width: 1000px) { ul { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
</style>
