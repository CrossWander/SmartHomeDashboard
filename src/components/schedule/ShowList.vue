<script setup lang="ts">
// The light and the outages in a row, as an agenda (mockups schedule-shows.png, Ґ of schedule-variants.png): when, what, how
// long or what charge it takes, ✓ or ✗. The one going on comes first, with how far it has gone; full has the day's past too.
import { computed } from 'vue'
import { aheadDay, clock, dayClock, formatDuration } from '../../devices/core/runway'
import { day as dayWord } from '../OutagesCard.vue'
import { dayEndOf, lightRuns, type Run } from '../scheduleCompact'
import type { ShowProps } from './types'
import { tr } from '../../i18n/tr'

const props = defineProps<ShowProps>()

const lasts = (from: number, to: number) => formatDuration((to - from) / 60_000)

const rows = computed(() => {
  const { f, now, size, day, offPlan } = props
  const runs = lightRuns(f.days)
  const present = runs.find((r) => r.from <= now && now < r.to)
  // The outage now begins when the stations saw it; the past is the schedule's, and says so. Off the schedule, the run
  // before now is cut short: by the schedule it goes on, so neither its end nor its length is said.
  const since = present?.light === false ? (props.fact?.since ?? null) : null
  const cut = (r: Run) => offPlan && r.to === present?.from
  const shown =
    size === 'full'
      ? runs.filter((r) => r.from < dayEndOf(day.start) && r.to > day.start)
      : runs.filter((r) => r.to > now && r.light !== null).slice(0, size === 'compact' ? 3 : undefined) // what is not known the row of now says

  // An outage's own title knows when its start or its end is not known: «Без світла до 17:00».
  const titles = new Map(f.days.flatMap((d) => d.outages).map((o) => [o.from, o.times]))
  const time = (r: Run, from: number) => {
    if (r.light === false && from === r.from && !cut(r)) return titles.get(from) || tr`зараз`
    if (r.open || cut(r)) return tr`з ${clock(new Date(from))}`
    return `${clock(new Date(from))}–${r.to - from < 86_400_000 ? clock(new Date(r.to)) : dayClock(new Date(r.to), now)}`
  }
  // Today goes without a word, but not in the list of tomorrow.
  const dayOf = (t: number) => (t < f.days[0].start ? dayWord(t, now) : aheadDay(new Date(t), now) || (day.start > now ? tr`сьогодні` : ''))

  return shown.map((r) => {
    const is = r.to <= now ? 'past' : r === present ? 'now' : ''
    const from = is === 'now' && since !== null ? since : r.from
    const need = r.light !== false || is === 'past' ? undefined : f.needs.find((n) => n.from < r.to && r.from < n.to)
    const takes = need && (need.need > 100 ? tr`потрібно понад 100 %` : tr`потрібно ≥ ${need.need} %`)
    const tip = size !== 'compact' && need?.tip
    const further = r.light === null ? tr`залежить від того, коли повернуть світло`
      : !r.open ? '' : r.light && f.days.length > 1 ? tr`щонайменше до кінця завтра` : is === 'now' && offPlan ? tr`коли повернеться\u00a0— невідомо` : tr`далі графіка ще немає`
    const line =
      is === 'now'
        ? [
            f.charge === 'offline' || f.seenAt !== null ? tr`зараз за графіком` : tr`зараз`, // no station on line sees the grid
            f.socNow !== null && `${f.socNow} %${f.socNext === null ? '' : ` → ≈ ${f.socNext} %`}`,
            further || ((size !== 'compact' || r.light || f.socNext === null) && tr`ще ${lasts(now, r.to)}`),
            size === 'full' && takes,
            tip,
          ]
        : need
          ? [tr`${takes}, буде ≈ ${need.will} %`, tip]
          : [is === 'past' && tr`за графіком`, further || (!cut(r) && lasts(from, r.to))]
    return {
      key: r.from, light: r.light, is, short: need?.ok === false, ok: need?.ok,
      day: dayOf(from), time: time(r, from),
      line: line.filter(Boolean).join(' · ').replace(/([≈≥]) /g, '$1\u00a0').replace(/(\d) (?=[%W])/g, '$1\u00a0'), // a number with its sign
      // How far it has gone, %; not with an end nobody knows.
      gone: is === 'now' && !r.open ? ((now - from) / (r.to - from)) * 100 : null,
    }
  })
})
</script>

<template>
  <ul class="runs">
    <li v-for="r in rows" :key="r.key" class="run" :class="[r.light === null ? 'unknown' : r.light ? 'on' : 'off', r.is, { short: r.short }]">
      <span class="time"><small v-if="r.day">{{ r.day }}</small> {{ r.time }}</span>
      <span class="what"><b>{{ r.light === null ? tr`Невідомо` : r.light ? tr`Світло` : tr`Без світла` }}</b> <span>{{ r.line }}</span></span>
      <span v-if="r.ok !== undefined" class="mark" role="img" :aria-label="r.ok ? tr`заряду вистачить` : tr`заряду не вистачить`">{{ r.ok ? '✓' : '✗' }}</span>
      <i v-if="r.gone !== null" class="gone" :style="`width:${r.gone}%`" />
    </li>
  </ul>
</template>

<style scoped>
.runs { display: flex; flex-direction: column; gap: 8px; margin: 0; padding: 0; list-style: none; }
.run {
  --edge: var(--ok-fill);
  position: relative; overflow: hidden; display: flex; align-items: center; gap: 12px; padding: 9px 14px 9px 16px;
  border-radius: 12px; background: var(--surface-3); font-size: 13px;
}
.run::before { content: ''; position: absolute; left: 0; top: 8px; bottom: 8px; width: 4px; border-radius: 0 3px 3px 0; background: var(--edge); }
.off { --edge: var(--warn-fill); }
.unknown { --edge: var(--muted); }
.now { background: var(--ok-bg); }
.now.off { background: var(--warn-bg); }
.short, .now.off { box-shadow: inset 0 0 0 1px var(--warn-line); }
/* Dimmed by its colours: see-through, its text would be too pale to read. */
.past { --edge: color-mix(in srgb, var(--ok-fill) 40%, transparent); background: transparent; box-shadow: inset 0 0 0 1px var(--line); }
.past.off { --edge: color-mix(in srgb, var(--warn-fill) 40%, transparent); }
.past, .past .what, .past .what b { color: var(--muted); }
.time { flex: none; width: 84px; font-weight: 600; font-variant-numeric: tabular-nums; }
.time small { display: block; font-size: 12px; font-weight: 500; color: var(--muted); }
.what { flex: 1; min-width: 0; line-height: 1.35; color: var(--text-2); }
.what b { display: block; font-size: 14px; font-weight: 620; color: var(--text); }
.mark { flex: none; font-size: 15px; font-weight: 700; color: var(--ok); }
.short .mark { color: var(--warn); }
.gone { position: absolute; left: 0; bottom: 0; height: 3px; background: var(--edge); }

/* A phone: the line under the time and the title, the whole width. */
@container (max-width: 335px) {
  .run { flex-wrap: wrap; align-items: flex-end; align-items: last baseline; gap: 2px 12px; } /* the title level with the time, not with the day over it */
  .what { display: contents; }
  .what b { flex: 1; }
  .mark { order: 1; }
  .what span { order: 2; flex: 0 0 100%; line-height: 1.35; color: var(--text-2); }
  .past .what span { color: var(--muted); }
}
</style>
