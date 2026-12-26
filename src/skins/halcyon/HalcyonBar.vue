<script setup lang="ts">
// Halcyon's way round the site: a rail of the sections at the window's left with the account at its foot, pills to where
// one goes most over the page, and the page's own buttons at the right. On a phone the rail is a bar at the bottom, and
// the name with the buttons is the top row. The clock is in «Зараз». Same props as HomeBar: App.vue swaps the two. While
// the blocks are edited the bar of edit mode takes the row, on a phone the whole of the skin's own; the rail stays.
import { computed } from 'vue'
import EditBar from '../../blocks/EditBar.vue'
import { editing, startEditing } from '../../blocks/editing'
import type { Screen } from '../../blocks/layout'
import AccountButton from '../../components/AccountButton.vue'
import { NAV } from '../../components/HomeBar.vue'
import { stationLabels, useStationInputs } from '../../devices/core/overview'
import { useStations } from '../../devices/core/stations'
import LookButton from '../LookButton.vue'
import HalcyonIcon from './HalcyonIcon.vue'
import { tr } from '../../i18n/tr'

const mode = defineModel<'simple' | 'detail'>('mode', { required: true })
const props = defineProps<{ page: string; editable?: Screen | null }>()

const ICONS = { home: 'home', energy: 'bolt', devices: 'list', rooms: 'rooms', site: 'gear' } as const
const SHORT: Partial<Record<string, string>> = { site: tr`Налашт.` } // five under one another's elbows on a phone
const section = computed(() => (props.page === 'device' ? 'devices' : props.page))

const edits = computed(() => !!props.editable && editing.value === props.editable)

const { current, select } = useStations()
const inputs = useStationInputs()
const stations = computed(() => {
  const labels = stationLabels(inputs.value.map((x) => x.input))
  return inputs.value.flatMap(({ st }, i) => (st.id.value ? [{ st, name: labels[i] }] : []))
})
</script>

<template>
  <EditBar v-if="edits" />
  <header class="hbar" :class="{ edits }">
    <a class="logo" href="#" :aria-label="tr`Розумний дім — на Огляд`"><span class="mark"><HalcyonIcon name="house" /></span><b>{{ tr`Розумний дім` }}</b></a>
    <nav class="rail" :aria-label="tr`Розділи`">
      <a v-for="n in NAV" :key="n.id" :href="n.href" :aria-label="n.label" :title="n.label" :aria-current="section === n.id ? 'page' : undefined">
        <HalcyonIcon :name="ICONS[n.id]" /><span>{{ SHORT[n.id] ?? n.label }}</span>
      </a>
    </nav>
    <nav v-if="!edits" class="pills" :aria-label="tr`Швидкий перехід`">
      <a class="twice" href="#" :aria-current="page === 'home' ? 'page' : undefined">{{ tr`Огляд` }}</a>
      <a v-for="s in stations" :key="s.st.id.value!" href="#station" :aria-current="page === 'device' && s.st === current ? 'page' : undefined" @click="select(s.st)">{{ s.name }}</a>
      <a class="twice" href="#energy" :aria-current="page === 'energy' ? 'page' : undefined">{{ tr`Енергія` }}</a>
      <a href="#wall">{{ tr`Стіна` }}</a>
    </nav>
    <div v-if="!edits" class="tools">
      <button type="button" class="rb" :aria-label="tr`Деталі`" :title="tr`Деталі — усі цифри`" :aria-pressed="mode === 'detail'" @click="mode = mode === 'detail' ? 'simple' : 'detail'">
        <HalcyonIcon name="sliders" />
      </button>
      <LookButton class="rb" />
      <button
        v-if="editable"
        type="button"
        class="rb pencil"
        :aria-label="tr`Змінити розкладку`"
        :title="tr`Змінити розкладку`"
        @click="startEditing(editable)"
      >
        <HalcyonIcon name="pen" />
      </button>
    </div>
    <div class="account"><AccountButton /></div>
  </header>
</template>

<style scoped>
.hbar { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.hbar.edits { display: contents; } /* what is left of it stands at the window's side */
a { text-decoration: none; }
a:focus-visible { outline-offset: -2px; }

/* The rail: over the whole height of the window, the mark at its head, the settings and the account at its foot. */
.rail { position: fixed; z-index: 4; left: 12px; top: 12px; bottom: 12px; width: 60px; display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 72px 0 10px; border-radius: var(--radius-card); background: var(--surface); border: 1px solid var(--line); }
.hbar:has(.who) .rail { padding-bottom: 66px; }
.rail a { display: grid; place-items: center; width: 44px; height: 44px; border-radius: 13px; color: var(--muted); }
.rail a:hover { color: var(--text); }
.rail a[aria-current='page'] { background: color-mix(in srgb, var(--accent) 18%, transparent); color: var(--text); }
.rail a:last-child { margin-top: auto; }
.rail span { display: none; }
.logo { position: fixed; z-index: 5; left: 21px; top: 22px; color: var(--text); }
.logo b { display: none; }
.mark { display: grid; place-items: center; width: 42px; height: 42px; border-radius: 13px; background: var(--accent); color: var(--ink); }
.account { position: fixed; z-index: 5; left: 20px; bottom: 23px; }
/* The account is at the window's foot here: its menu opens beside it, not under. */
.account :deep(.menu) { inset: auto auto 23px 84px; }

/* Whole at any width: what has no room in the row goes to the next one, and a name longer than a row wraps. */
.pills { display: flex; flex-wrap: wrap; gap: 2px; min-width: 0; padding: 4px; border-radius: 25px; background: var(--surface); border: 1px solid var(--line); }
.pills a { display: inline-flex; align-items: center; min-width: 0; min-height: 40px; padding: 0 17px; border-radius: 20px; color: var(--text-2); font-size: 14px; font-weight: 560; overflow-wrap: anywhere; }
.pills a:hover { color: var(--text); }
.pills a[aria-current='page'] { background: var(--accent); color: var(--ink); }

.tools { display: flex; gap: 8px; }
.tools :deep(.rb) { display: grid; place-items: center; width: 44px; padding: 0; border-radius: 50%; background: var(--surface); border: 1px solid var(--line); color: var(--text-2); }
.tools :deep(.rb:hover) { color: var(--text); }
.tools :deep(.rb[aria-pressed='true']) { background: color-mix(in srgb, var(--accent) 18%, transparent); border-color: color-mix(in srgb, var(--accent) 45%, transparent); color: var(--text); }

@media (max-width: 600px) {
  .hbar { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; gap: 12px 6px; }
  .hbar.edits { display: none; }
  /* One line high, wrapping: a name that has no room beside the buttons drops out of sight whole. */
  .logo { position: static; display: flex; flex-wrap: wrap; gap: 8px; justify-self: start; height: 36px; overflow: hidden; }
  .logo b { display: block; font: 700 16px/36px var(--display); white-space: nowrap; }
  .mark { width: 36px; height: 36px; border-radius: 11px; }
  .tools { gap: 6px; }
  .account { position: static; }
  .account :deep(.menu) { inset: 72px 14px auto auto; }
  /* Under the name and the buttons; what the bar below has too is left out. */
  .pills { grid-area: 2 / 1 / auto / -1; justify-self: start; }
  .pills a { padding: 0 14px; }
  .pills .twice { display: none; }
  .rail { z-index: 6; left: 12px; right: 12px; top: auto; bottom: calc(12px + env(safe-area-inset-bottom)); width: auto; flex-direction: row; justify-content: space-between; gap: 0; padding: 6px; background: var(--surface-solid); box-shadow: 0 10px 30px rgb(0 0 0 / 30%); }
  .hbar:has(.who) .rail { padding-bottom: 6px; }
  .rail a { flex: 1 1 0; min-width: min-content; width: auto; padding-inline: 2px; height: 50px; align-content: center; gap: 3px; border-radius: 14px; font-size: 11px; }
  .rail a:last-child { margin-top: 0; }
  .rail span { display: block; }
}
</style>
