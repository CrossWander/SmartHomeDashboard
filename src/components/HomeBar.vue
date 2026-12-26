<script lang="ts">
import { tr } from '../i18n/tr'
export const NAV = [
  { id: 'home', label: tr`Огляд`, href: '#' },
  { id: 'energy', label: tr`Енергія`, href: '#energy' },
  { id: 'devices', label: tr`Пристрої`, href: '#devices' },
  { id: 'rooms', label: tr`Кімнати`, href: '#rooms' },
  { id: 'site', label: tr`Налаштування`, href: '#site' }, // the scenarios and what is the same for every station
] as const
</script>

<script setup lang="ts">
// The top bar of every page but the wall (mockup 1): the name, the sections, the level of detail, the theme, the account, the clock.
import { computed, onMounted, onUnmounted, ref } from 'vue'
import EditBar from '../blocks/EditBar.vue'
import { editing, startEditing } from '../blocks/editing'
import type { Screen } from '../blocks/layout'
import LookButton from '../skins/LookButton.vue'
import AccountButton from './AccountButton.vue'
import { locale } from '../i18n/lang'

const mode = defineModel<'simple' | 'detail'>('mode', { required: true })
// page: as in App.vue; a station's own page («device») is among the devices. editable: the screen whose blocks the pencil
// changes; none — the page has no layout to change.
const props = defineProps<{ page: string; editable?: Screen | null }>()
const section = computed(() => (props.page === 'device' ? 'devices' : props.page))

const now = ref(new Date())
let tick = 0
onMounted(() => (tick = window.setInterval(() => (now.value = new Date()), 15_000)))
onUnmounted(() => clearInterval(tick))
const TIME = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' })
const DATE = new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'long' })
const time = computed(() => TIME.format(now.value))
const date = computed(() => DATE.format(now.value))
</script>

<template>
  <EditBar v-if="editable && editing === editable" />
  <header v-else class="bar">
    <div class="left">
      <div class="brand">
        <svg width="30" height="28" viewBox="40 56 432 400" aria-hidden="true"><path d="M256 92 L436 254 H392 V416 H120 V254 H76 Z" fill="#6AA8FF" stroke="#6AA8FF" stroke-width="36" stroke-linejoin="round" /><path d="M284 176 L196 300 H252 L230 388 L320 252 H264 Z" fill="#F2B84B" stroke="#F2B84B" stroke-width="14" stroke-linejoin="round" /></svg>{{ tr`Розумний дім` }}
      </div>
      <nav :aria-label="tr`Розділи`">
        <a v-for="n in NAV" :key="n.id" :href="n.href" :aria-current="section === n.id ? 'page' : undefined">{{ n.label }}</a>
      </nav>
    </div>
    <div class="right" :class="{ tight: editable }">
      <!-- One chip, not two buttons: off is the short view, on adds every number; the name says what it adds. -->
      <button type="button" class="chip" :aria-pressed="mode === 'detail'" @click="mode = mode === 'detail' ? 'simple' : 'detail'">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path v-if="mode === 'detail'" d="M5 12.5l4.5 4.5L19 7.5" /><path v-else d="M12 6v12M6 12h12" />
        </svg>{{ tr`Деталі` }}
      </button>
      <LookButton class="theme" />
      <button
        v-if="editable"
        type="button"
        class="theme pencil"
        :aria-label="tr`Змінити розкладку`"
        :title="tr`Змінити розкладку`"
        @click="startEditing(editable)"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z" /><path d="M13.5 6.5l4 4" /></svg>
      </button>
      <div class="clock"><b>{{ time }}</b>{{ date }}</div>
      <AccountButton />
    </div>
  </header>
</template>

<style scoped>
.bar { position: relative; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 16px; }
.left { display: flex; flex-wrap: wrap; align-items: center; gap: 20px; }
.brand { display: flex; align-items: center; gap: 10px; font-family: var(--display); font-size: 24px; font-weight: 800; }
nav { display: flex; flex-wrap: wrap; gap: 4px; }
nav a { display: inline-flex; align-items: center; min-height: 44px; padding: 0 14px; border-radius: 10px; color: var(--text-2); text-decoration: none; font-size: 14px; }
nav a[aria-current='page'] { background: var(--raised); color: var(--text); font-weight: 600; }
.right { display: flex; align-items: center; gap: 14px; }
.chip { display: inline-flex; align-items: center; gap: 6px; padding: 0 16px 0 12px; border-radius: 22px; background: transparent; color: var(--text); border: 1px solid var(--line-2); }
.chip[aria-pressed='true'] { background: var(--ok-bg); border-color: var(--ok); color: var(--ok); }
.right :deep(.theme) { display: inline-flex; align-items: center; justify-content: center; width: 44px; padding: 0; background: transparent; color: var(--text-2); border: 1px solid var(--line); border-radius: 12px; }

/* A phone with the pencil too: the buttons closer, so the date stays on one line. */
@media (max-width: 400px) { .right.tight { gap: 8px; } }
.clock { text-align: right; font-size: 13px; color: var(--muted); line-height: 1.3; }
.clock b { display: block; font-size: 16px; color: var(--text); }
/* A phone: the account goes to the empty corner by the name, so the level and the clock stay on one line as before. */
@media (max-width: 480px) { .bar :deep(.who) { position: absolute; top: -6px; right: 0; } }
</style>
