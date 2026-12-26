<script setup lang="ts">
// «Потрібна увага»: what of all the stations wants a look, and under it how the site itself is — the link to the
// stations, the cloud, Telegram: only what it knows. «Усе гаразд» only while every station answers and no outage ahead
// needs more charge than there will be.
import { computed } from 'vue'
import { cap } from '../../components/scheduleCompact'
import { useHouseForecast } from '../../components/useHouseForecast'
import { cloud } from '../../devices/core/cloud/cloud'
import { homeOverview, useStationInputs } from '../../devices/core/overview'
import { clock } from '../../devices/core/runway'
import { useStations } from '../../devices/core/stations'
import { telegram } from '../../devices/core/telegram'
import HalcyonIcon from './HalcyonIcon.vue'
import { tr } from '../../i18n/tr'

const { select } = useStations()
const inputs = useStationInputs()
const { f } = useHouseForecast(() => inputs.value.map((x) => x.st))
const attention = computed(() => {
  const said = homeOverview(inputs.value.map((x) => x.input)).attention
  // Of the outage going on the station's own notice has said it already.
  const short = f.value.needs.find((n) => !n.ok && !(said.length && n.now))
  return [...said, ...(short ? [{ tone: 'warn' as const, title: tr`Заряду не вистачить: ${short.span}`, text: `${cap(short.tip)}.`, at: null }] : [])]
})

type Row = { icon: 'bt' | 'station' | 'cloud' | 'send'; name: string; text: string; tone: 'ok' | 'warn' | 'off'; title?: string }
const bluetooth = computed<Row>(() => {
  const all = inputs.value.map((x) => x.st)
  const row = (text: string, tone: Row['tone']): Row => ({ icon: 'bt', name: 'Bluetooth', text, tone })
  if (all.length > 1) {
    // Some may answer through the cloud: not «Bluetooth».
    const n = all.filter((st) => st.live.value).length
    return { icon: 'station', name: tr`Станції`, text: tr`${n} з ${all.length} на зв’язку`, tone: n === all.length ? 'ok' : 'warn' }
  }
  const st = all[0]
  if (st.state.value === 'connected') return row(tr`на зв’язку`, 'ok')
  if (st.live.value) return row(tr`через хмару`, 'ok') // another device holds the station's Bluetooth
  if (st.state.value === 'unsupported') return row(tr`цей браузер не вміє`, 'off')
  return st.state.value === 'idle' ? row(tr`не підключено`, 'off') : row(tr`підключаюсь…`, 'warn')
})
const rows = computed<Row[]>(() => {
  const { state, synced, error } = cloud
  const said = {
    off: null, // built without the cloud's keys: there is none
    out: { text: tr`не увійшли`, tone: 'off' },
    syncing: { text: tr`синхронізую…`, tone: 'ok' },
    on: { text: synced.value ? tr`синхронізовано о ${clock(new Date(synced.value))}` : tr`увімкнено`, tone: 'ok' },
    error: { text: tr`не синхронізується`, tone: 'warn', title: error.value },
  } as const
  const c = said[state.value]
  return [
    bluetooth.value,
    ...(c ? [{ icon: 'cloud', name: tr`Хмара`, ...c } as Row] : []),
    { icon: 'send', name: 'Telegram', ...(telegram.value.chat ? { text: tr`увімкнено`, tone: 'ok' } : { text: tr`не налаштовано`, tone: 'off' }) } as Row,
  ]
})
const head = computed(() => {
  if (attention.value.length) return { tone: 'warn', icon: 'alert', title: tr`Потрібна увага` } as const
  if (bluetooth.value.tone === 'ok' && rows.value.every((r) => r.tone !== 'warn')) return { tone: 'ok', icon: null, title: tr`Усе гаразд` } as const
  return { tone: 'idle', icon: 'bt', title: tr`Зв’язок` } as const
})
</script>

<template>
  <section class="card" aria-labelledby="att-h">
    <div class="head" :class="head.tone">
      <span class="mark" aria-hidden="true"><HalcyonIcon v-if="head.icon" :name="head.icon" /><svg v-else width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg></span>
      <h2 id="att-h">{{ head.title }}</h2>
    </div>
    <div v-for="(a, i) in attention" :key="i" class="att" :class="a.tone">
      <p><b>{{ a.title }}</b>{{ ' ' }}<span>{{ a.text }}</span></p>
      <a v-if="a.at !== null" href="#station" @click="select(inputs[a.at].st)">{{ tr`Відкрити` }}</a>
    </div>
    <ul>
      <li v-for="r in rows" :key="r.icon" :title="r.title">
        <HalcyonIcon :name="r.icon" :size="17" /><span class="name">{{ r.name }}</span><span class="val"><i :class="r.tone" />{{ r.text }}</span>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.card { display: flex; flex-direction: column; gap: 14px; padding: 20px; }
.head { display: flex; align-items: center; gap: 12px; }
h2 { font-size: 17px; font-weight: 620; }
.mark { display: grid; place-items: center; flex: none; width: 44px; height: 44px; border-radius: 50%; background: var(--surface-3); }
.warn .mark { background: var(--warn-bg); color: var(--warn); }
.ok .mark { background: var(--ok-bg); color: var(--ok); }
.att { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; padding: 12px 14px; border-radius: 16px; background: var(--surface-3); box-shadow: inset 3px 0 0 var(--warn-fill); }
.att.err { box-shadow: inset 3px 0 0 var(--err-fill); }
.att p { flex: 1 1 190px; margin: 0; font-size: 13px; line-height: 1.45; color: var(--text-2); }
.att b { display: block; font-size: 14px; font-weight: 620; color: var(--text); }
.att a { display: inline-flex; align-items: center; min-height: 40px; padding: 0 16px; border: 1px solid var(--line-3); border-radius: 999px; color: var(--text); font-size: 13px; font-weight: 600; text-decoration: none; }
.att a:hover { background: var(--raised); }
ul { display: flex; flex-direction: column; margin: 0; padding: 0; list-style: none; }
li { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 10px; padding: 7px 0; font-size: 14px; color: var(--text-2); }
li svg { color: var(--muted); }
.name { flex: 1; }
.val { display: inline-flex; align-items: center; gap: 7px; font-size: 12px; }
.val i { flex: none; width: 7px; height: 7px; border-radius: 50%; background: var(--ok-fill); }
.val i.warn { background: var(--warn-fill); }
.val i.off { background: var(--line-3); }
</style>
