<script setup lang="ts">
import { computed, watch } from 'vue'
import { returnClock, returnMoment, setReturnClock } from '../devices/fossibot/powerReturn'
import type { Status } from '../devices/fossibot/protocol'
import { clock, dayClock, formatDuration, headline, runwayOf, vsPowerReturn } from '../devices/fossibot/runway'

// stale: the link is down, so `status` is what the station said at `asOf`, not now. limit: the charge limit, %.
const props = defineProps<{ status: Status; stale: boolean; asOf: number | null; limit?: number }>()

const returnAt = computed({ get: () => returnClock(Date.now()), set: (v: string) => setReturnClock(v, Date.now()) })
// Power came back at the given time while the page was open: clear it for the next outage.
watch(
  () => props.status,
  () => {
    if (returnAt.value && !returnClock(Date.now())) returnAt.value = ''
  },
)

// Counted from the moment the reading was taken; recomputed on every frame.
const at = computed(() => props.asOf ?? Date.now())
const runway = computed(() => runwayOf(props.status, at.value))
const head = computed(() => headline(runway.value, at.value, props.limit))
// "післязавтра 02:35" is set as a smaller word above the time: at 84 px it would not fit on one line.
const big = computed(() => {
  const m = head.value?.value.match(/^(.+) (\d\d:\d\d)$/)
  return m ? { day: m[1], time: m[2] } : { day: '', time: head.value?.value ?? '' }
})
// With the grid on the light is already here: there is nothing to ask.
const grid = computed(() => props.status.gridHz > 0)
const vs = computed(() => {
  const r = runway.value
  const now = Date.now()
  const moment = returnMoment(now)
  if (props.stale || r.kind !== 'discharging' || !moment) return null
  return { ...vsPowerReturn(r.minutesLeft, props.status.outTotal, now, moment), when: dayClock(moment, now) }
})
const LONG = 48 * 60
</script>

<template>
  <section class="card runway" aria-labelledby="runway-h">
    <div class="answer">
      <template v-if="head">
        <div id="runway-h" class="label">{{ head.label }}</div>
        <div class="time" :class="stale ? 'stale' : runway.kind === 'discharging' ? 'warn' : 'ok'"><span v-if="big.day" class="day">{{ big.day }}</span>{{ big.time }}</div>
      </template>
      <template v-else>
        <div id="runway-h" class="label">Батарея</div>
        <div class="time text" :class="{ stale }">Не розряджається</div>
      </template>

      <div v-if="stale && asOf" class="sub lost">Зв’язку зі станцією немає — це дані на {{ clock(new Date(asOf)) }}.</div>
      <div v-else-if="runway.kind === 'discharging'" class="sub">
        {{ runway.minutesLeft <= LONG ? `ще ${formatDuration(runway.minutesLeft)}, якщо` : 'Якщо' }} споживання не зміниться
      </div>
      <div v-else-if="runway.kind === 'charging'" class="sub">ще {{ formatDuration(runway.minutesToFull) }}, заряджання {{ status.inTotal }} W</div>
      <div v-else-if="grid" class="sub">Мережа є — прилади живляться від мережі.</div>
      <div v-else-if="status.outTotal" class="sub">Вхід покриває споживання — батарея не розряджається.</div>
      <div v-else class="sub">Станція нічого не віддає й не заряджається.</div>
    </div>

    <!-- The schedule time is typed in here; the panel turns amber when the charge falls short, as in the mockup. -->
    <div v-if="!grid" class="panel" :class="vs ? (vs.reaches ? 'enough' : 'short') : 'ask'">
      <template v-if="vs && !vs.reaches">
        <div class="title">Світло за графіком ~{{ vs.when }} — станції не вистачить приблизно {{ formatDuration(-vs.marginMin) }}</div>
        <div v-if="vs.maxLoadW < 10" class="text">Дотягнути не вийде навіть без навантаження — заряду замало.</div>
        <div v-else class="text">Щоб дотягнути, навантаження має бути до <b>{{ vs.maxLoadW }} W</b> (зараз {{ status.outTotal }} W).</div>
      </template>
      <div v-else-if="vs" class="title">Світло за графіком ~{{ vs.when }} — станція дотягне із запасом {{ formatDuration(vs.marginMin) }}</div>
      <template v-else>
        <div class="title">Коли дадуть світло?</div>
        <div class="text">{{ stale ? 'Порахую, коли станція знову буде на зв’язку.' : 'Вкажіть час за графіком — порахую, чи вистачить заряду.' }}</div>
      </template>
      <label class="field">
        <span>Світло за графіком о</span>
        <input v-model="returnAt" type="time" />
      </label>
    </div>
  </section>
</template>

<style scoped>
.runway { display: flex; flex-wrap: wrap; gap: 24px; padding: 26px; }
.answer { flex: 1 1 320px; min-width: 0; }
.time { font-family: var(--display); font-size: clamp(48px, 13vw, 84px); font-weight: 800; line-height: 1; letter-spacing: -0.03em; margin-top: 4px; }
.day { display: block; margin-bottom: 4px; font-size: 0.42em; letter-spacing: -0.01em; }
.time.text { font-size: clamp(28px, 7.5vw, 52px); }
.time.warn { color: var(--warn); }
.time.ok { color: var(--ok); }
.time.stale { color: var(--muted); }
.sub { font-size: 16px; color: var(--text-2); margin-top: 8px; }
.sub.lost { color: var(--warn); }
/* 462 = the mockup's 420 px content-box basis plus its padding and border. */
.panel { flex: 1.3 1 462px; min-width: 0; padding: 18px 20px; border-radius: 14px; }
.panel.short { background: #211B11; border: 1px solid #4A3B1C; }
.panel.enough { background: #12201A; border: 1px solid #1E4A33; }
.panel.ask { background: var(--raised); border: 1px solid var(--line); }
.title { font-weight: 600; font-size: 16px; }
.text { font-size: 14px; color: var(--text-2); margin-top: 10px; }
.text b { color: var(--text); }
.field { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-top: 14px; font-size: 14px; color: var(--muted); }
.field input { min-height: 40px; padding: 0 12px; font: inherit; font-size: 15px; color: var(--text); background: var(--surface); border: 1px solid var(--line); border-radius: 9px; }
@media (max-width: 600px) { .panel { flex-basis: 100%; } }
</style>
