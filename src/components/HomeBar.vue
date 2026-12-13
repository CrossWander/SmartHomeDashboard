<script lang="ts">
export const NAV = [
  { id: 'home', label: 'Огляд', href: '#' },
  { id: 'energy', label: 'Енергія', href: '#energy' },
  { id: 'devices', label: 'Пристрої', href: '#devices' },
  { id: 'rooms', label: 'Кімнати', href: '#rooms' },
  { id: 'site', label: 'Налаштування', href: '#site' }, // the scenarios and what is the same for every station
] as const
</script>

<script setup lang="ts">
// The top bar of every page but the wall (mockup 1): "Дім", the sections, the level of detail, the account, the clock.
import { computed, onMounted, onUnmounted, ref } from 'vue'
import AccountButton from './AccountButton.vue'

const mode = defineModel<'simple' | 'detail'>('mode', { required: true })
defineProps<{ page: string }>()

const now = ref(new Date())
let tick = 0
onMounted(() => (tick = window.setInterval(() => (now.value = new Date()), 15_000)))
onUnmounted(() => clearInterval(tick))
const TIME = new Intl.DateTimeFormat('uk-UA', { hour: '2-digit', minute: '2-digit' })
const DATE = new Intl.DateTimeFormat('uk-UA', { weekday: 'short', day: 'numeric', month: 'long' })
const time = computed(() => TIME.format(now.value))
const date = computed(() => DATE.format(now.value))
</script>

<template>
  <header class="bar">
    <div class="left">
      <div class="brand">Дім</div>
      <nav aria-label="Розділи">
        <a v-for="n in NAV" :key="n.id" :href="n.href" :aria-current="page === n.id ? 'page' : undefined">{{ n.label }}</a>
      </nav>
    </div>
    <div class="right">
      <div class="seg" role="group" aria-label="Рівень деталізації">
        <button type="button" :aria-pressed="mode === 'simple'" @click="mode = 'simple'">Простий</button>
        <button type="button" :aria-pressed="mode === 'detail'" @click="mode = 'detail'">Детальний</button>
      </div>
      <div class="clock"><b>{{ time }}</b>{{ date }}</div>
      <AccountButton />
    </div>
  </header>
</template>

<style scoped>
.bar { position: relative; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 16px; }
.left { display: flex; flex-wrap: wrap; align-items: center; gap: 20px; }
.brand { font-family: var(--display); font-size: 24px; font-weight: 800; }
nav { display: flex; flex-wrap: wrap; gap: 4px; }
nav a { display: inline-flex; align-items: center; min-height: 44px; padding: 0 14px; border-radius: 10px; color: var(--text-2); text-decoration: none; font-size: 14px; }
nav a[aria-current='page'] { background: var(--raised); color: var(--text); font-weight: 600; }
.right { display: flex; align-items: center; gap: 14px; }
.seg button { font-weight: 600; }
.clock { text-align: right; font-size: 13px; color: var(--muted); line-height: 1.3; }
.clock b { display: block; font-size: 16px; color: var(--text); }
/* A phone: the account goes to the empty corner by "Дім", so the level and the clock stay on one line as before. */
@media (max-width: 480px) { .bar :deep(.who) { position: absolute; top: -6px; right: 0; } }
</style>
