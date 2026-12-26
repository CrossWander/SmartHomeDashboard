<script setup lang="ts">
// «Виходи»: each output of the station and its lamp — on or off, and what it gives. Only shown: nothing here is a switch.
import { computed, reactive, type Ref } from 'vue'
import { useStation } from '../devices/core/stations'
import { dcOutW } from '../devices/fossibot/energy'
import { flowOf } from '../devices/fossibot/flow'
import type { Status } from '../devices/fossibot/protocol'
import HalcyonIcon from '../skins/halcyon/HalcyonIcon.vue'
import { useRunway } from './useRunway'
import { tr } from '../i18n/tr'

const { status, settings, lastUpdate, live } = useStation()
const { sub } = useRunway(reactive({ status: status as Ref<Status>, stale: computed(() => !live.value), asOf: lastUpdate }))

const LAMP = { off: '', on: '', sos: 'SOS', flash: tr`мигання` } as const
const rows = computed(() => {
  const s = status.value!
  const [ac, usb, dc] = flowOf(s).outputs
  return [
    { ...ac, icon: 'plug', watts: ac.text, how: '' },
    { ...usb, icon: 'usb', watts: usb.text, how: '' },
    { ...dc, icon: null, watts: `≈ ${dcOutW(s)} W`, how: '' },
    // What the lamp takes the station does not say.
    { label: tr`Лампа`, on: s.outputs.light, icon: 'bulb', watts: '—', how: LAMP[settings.value?.lightMode ?? 'on'] },
  ] as const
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
li { display: grid; grid-template-columns: 40px minmax(0, 1fr) auto; gap: 12px; align-items: center; padding: 9px 0; }
.ic { display: grid; place-items: center; width: 40px; height: 40px; border-radius: 50%; background: var(--surface-3); color: var(--muted); font-size: 12px; font-weight: 700; }
.on .ic { background: color-mix(in srgb, var(--warn-fill) 14%, transparent); color: var(--warn); }
.what b { display: block; font-size: 14px; font-weight: 600; }
.state { font-size: 12px; color: var(--muted); }
.on .state { color: var(--ok); }
.watts { font-size: 15px; font-weight: 620; color: var(--muted); white-space: nowrap; }
.on .watts { color: var(--text); }
p { margin: 0; font-size: 12px; line-height: 1.45; color: var(--muted); }
.lost { font-size: 13px; color: var(--warn); }
@container (min-width: 520px) { ul { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@container (min-width: 1000px) { ul { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
</style>
