<script setup lang="ts">
import type { BatteryDraw } from '../devices/core/energy'
import { formatDuration } from '../devices/core/runway'
import type { Status } from '../devices/fossibot/protocol'
import { useRunway } from './useRunway'
import { tr } from '../i18n/tr'

// stale: the link is down, so `status` is what the station said at `asOf`, not now. limit: the charge limit, %.
// instant: the battery draw now, for the load advice.
const props = defineProps<{ status: Status; stale: boolean; asOf: number | null; limit?: number; instant?: BatteryDraw | null }>()
const { returnAt, runway, head, big, grid, vs, sub, scheduled } = useRunway(props)
</script>

<template>
  <section class="card runway" aria-labelledby="runway-h">
    <div class="answer">
      <template v-if="head">
        <div id="runway-h" class="label">{{ head.label }}</div>
        <div class="time" :class="stale ? 'stale' : runway.kind === 'discharging' ? 'warn' : 'ok'"><span v-if="big.day" class="day">{{ big.day }}</span>{{ big.time }}</div>
      </template>
      <template v-else>
        <div id="runway-h" class="label">{{ tr`Батарея` }}</div>
        <div class="time text" :class="{ stale }">{{ tr`Не розряджається` }}</div>
      </template>

      <div class="sub" :class="{ lost: sub.lost }">{{ sub.text }}</div>
    </div>

    <!-- The schedule time is typed in here; the panel turns amber when the charge falls short, as in the mockup. -->
    <div v-if="!grid" class="panel" :class="vs ? (vs.reaches ? 'enough' : 'short') : 'ask'">
      <template v-if="vs && !vs.reaches">
        <div class="title">{{ tr`Світло за графіком ~${vs.when} — станції не вистачить приблизно ${formatDuration(-vs.marginMin)}` }}</div>
        <div v-if="vs.maxLoadW < 10" class="text">{{ tr`Дотягнути не вийде навіть без навантаження — заряду замало.` }}</div>
        <div v-else class="text">{{ tr`Щоб дотягнути, навантаження має бути до` }} <b>{{ vs.maxLoadW }} W</b> {{ tr`(зараз ${status.outTotal} W).` }}</div>
      </template>
      <div v-else-if="vs" class="title">{{ tr`Світло за графіком ~${vs.when} — станція дотягне із запасом ${formatDuration(vs.marginMin)}` }}</div>
      <template v-else>
        <div class="title">{{ tr`Коли дадуть світло?` }}</div>
        <div class="text">{{ stale ? tr`Порахую, коли станція знову буде на зв’язку.` : tr`Вкажіть час за графіком — порахую, чи вистачить заряду.` }}</div>
      </template>
      <label class="field">
        <span>{{ tr`Світло за графіком о` }}</span>
        <input v-model="returnAt" type="time" />
        <span v-if="scheduled" class="src">{{ tr`з графіка черги ${scheduled}` }}</span>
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
.panel.short { background: var(--warn-bg); border: 1px solid var(--warn-line); }
.panel.enough { background: var(--ok-bg); border: 1px solid var(--ok-line); }
.panel.ask { background: var(--raised); border: 1px solid var(--line); }
.title { font-weight: 600; font-size: 16px; }
.text { font-size: 14px; color: var(--text-2); margin-top: 10px; }
.text b { color: var(--text); }
.field { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-top: 14px; font-size: 14px; color: var(--muted); }
.src { font-size: 12px; }
.field input { min-height: 40px; padding: 0 12px; font: inherit; font-size: 15px; color: var(--text); background: var(--surface); border: 1px solid var(--line); border-radius: 9px; }
@media (max-width: 600px) { .panel { flex-basis: 100%; } }
</style>
