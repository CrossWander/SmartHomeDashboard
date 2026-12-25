<script setup lang="ts">
// «Світло по годинах» with a choice of shows (mockups schedule-sizes.png, schedule-shows.png): the frame — the light now and
// until when, the charge now and then, the nearest trouble — around the picture of the show.
import { computed, useId } from 'vue'
import { clock } from '../../devices/core/runway'
import type { Station } from '../../devices/core/station'
import HalcyonIcon from '../../skins/halcyon/HalcyonIcon.vue'
import { compactStatus, seenNote } from '../scheduleCompact'
import { SHOWS } from './shows'
import type { Size } from './types'
import { useScheduleDay } from './useScheduleDay'

const props = defineProps<{ stations: Station[]; askQueue?: boolean; show: string; size: Size }>()
const { queue, fetched, state, now, batteries, f, limit, seen, fact, problem, why, noTomorrow } = useScheduleDay(() => props.stations)
const id = useId()

const picture = computed(() => (SHOWS.find((s) => s.id === props.show) ?? SHOWS[0]).picture)
const status = computed(() => compactStatus(f.value, now.value))
const nowTag = computed(() => {
  const soc = f.value.socNow === null ? '' : `${f.value.socNow} %`
  return seen.value ? `${seen.value} · ${soc}` : `зараз ${soc}`.trim()
})
const note = computed(() => why.value || seenNote(batteries.value, now.value))
// Emergency outages switch the schedule off: with today's hours shown, those the file declares are tomorrow's.
const warns = computed(() =>
  [status.value.warn, noTomorrow.value && state.value === 'emergency' ? 'На завтра оголошено екстрені відключення — світло можуть вимкнути будь-коли.' : null].filter((w) => w !== null),
)
</script>

<template>
  <section v-if="queue || askQueue" class="card" :aria-labelledby="id">
    <div class="head">
      <h2 :id="id">Світло по годинах</h2>
      <a v-if="queue" class="side" href="#site" title="Змінити чергу">черга {{ queue }}<span v-if="fetched" class="when"> · оновлено {{ clock(new Date(fetched)) }}</span></a>
    </div>
    <p v-if="!queue" class="say">Вкажіть свою чергу в <a href="#site">Налаштуваннях</a> — тут з’явиться світло по годинах і заряд станції.</p>
    <p v-else-if="problem" class="say">{{ problem }}</p>
    <template v-else>
      <div class="state">
        <b>{{ status.title }}</b>
        <span v-if="status.pill" class="pill" :class="{ bad: !status.pill.ok }">{{ status.pill.text }}</span>
      </div>
      <component :is="picture" :day="f.days[0]" :now="now" :f="f" :limit="limit" :status="status" :size="size" :fact="fact" :now-tag="nowTag" />
      <p v-for="w in warns" :key="w" class="warn"><HalcyonIcon name="alert" :size="15" />{{ w }}</p>
      <p v-if="note" class="why">{{ note }}</p>
    </template>
  </section>
</template>

<style scoped>
.card { container-type: inline-size; display: flex; flex-direction: column; gap: 10px; padding: 16px 18px; }
.head, .state { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 8px; }
h2 { font-size: 15px; font-weight: 620; }
/* The queue is changed in «Налаштування»: a finger has the height of a button to hit. */
.side { padding: 14px 0; margin: -14px 0; font-size: 12px; color: var(--muted); text-decoration: none; }
.side:hover { color: var(--text); }
.when { display: none; }
.state b { font-size: clamp(17px, 5.9cqi, 20px); font-weight: 660; letter-spacing: -0.01em; } /* smaller in a narrow card: in one row with the charge */
.pill { padding: 4px 10px; border-radius: 999px; background: var(--ok-bg); color: var(--ok); font-size: 13px; font-weight: 620; white-space: nowrap; }
.pill.bad { background: var(--warn-bg); color: var(--warn); }
.say, .warn, .why { margin: 0; }
.say { font-size: 14px; color: var(--text-2); }
.warn { display: flex; gap: 6px; font-size: 13px; font-weight: 560; color: var(--warn); }
.warn svg { margin-top: 2px; }
.why { font-size: 12px; color: var(--muted); }

@container (max-width: 335px) { .pill { padding: 4px 8px; font-size: 12px; } }
@container (min-width: 560px) { .when { display: inline; } }
</style>
