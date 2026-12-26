<script setup lang="ts">
// No props: reads the link state and counters from useStation().
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useStation } from '../devices/core/stations'
import { locale } from '../i18n/lang'
import { tr } from '../i18n/tr'

const { state, share, source, live, deviceName, mac, lastUpdate, bytesIn, rejected, crcIgnored, disconnect } = useStation()

const now = ref(Date.now())
let tick = 0
onMounted(() => (tick = window.setInterval(() => (now.value = Date.now()), 1000)))
onUnmounted(() => clearInterval(tick))

const STATE = {
  unsupported: { text: tr`Bluetooth недоступний`, tone: 'err' },
  idle: { text: tr`не підключено`, tone: '' },
  connecting: { text: tr`підключення…`, tone: '' },
  connected: { text: tr`на зв’язку`, tone: 'ok' },
  reconnecting: { text: tr`зв’язок втрачено, перепідключаюсь`, tone: 'warn' },
} as const

// Bluetooth here not in use while another device sends the station's numbers through the account: that is the link.
const shown = computed(() =>
  source.value === 'cloud' && live.value && (state.value === 'idle' || state.value === 'unsupported')
    ? { text: tr`через інший пристрій, із хмари`, tone: 'ok' }
    : STATE[state.value],
)

const ago = computed(() => {
  if (lastUpdate.value === null) return tr`ще не було`
  const s = Math.max(0, Math.round((now.value - lastUpdate.value) / 1000))
  return s < 60 ? tr`${s} с тому` : tr`${Math.floor(s / 60)} хв тому`
})
</script>

<template>
  <section class="card link" aria-labelledby="link-h">
    <h2 id="link-h">{{ tr`Зв’язок` }}</h2>
    <dl>
      <div><dt>Bluetooth</dt><dd>{{ deviceName ?? '—' }}</dd></div>
      <div v-if="mac"><dt>MAC</dt><dd>{{ mac }}</dd></div>
      <div class="now"><dt>{{ tr`Стан` }}</dt><dd :class="shown.tone">{{ shown.text }}</dd></div>
      <div><dt>{{ tr`Опитування` }}</dt><dd>{{ share ? tr`раз на хвилину, між читаннями станція вільна` : tr`кожні 3 с` }}</dd></div>
      <div><dt>{{ tr`Читання налаштувань` }}</dt><dd>{{ share ? tr`раз на 5 хв` : tr`раз на хвилину` }}</dd></div>
      <div><dt>{{ tr`Остання відповідь` }}</dt><dd>{{ ago }}</dd></div>
      <div><dt>{{ tr`Отримано` }}</dt><dd>{{ tr`${bytesIn.toLocaleString(locale)} байт` }}</dd></div>
      <div><dt>{{ tr`Відкинуто кадрів` }}</dt><dd>{{ rejected }}</dd></div>
      <div>
        <dt>{{ tr`Контрольна сума` }}</dt>
        <dd :class="{ warn: crcIgnored }">{{ crcIgnored ? tr`не збігається — дані приймаються без неї` : tr`перевіряється` }}</dd>
      </div>
    </dl>
    <button v-if="state === 'connected' || state === 'reconnecting'" class="ghost off" @click="disconnect()">{{ tr`Відключити станцію` }}</button>
  </section>
</template>

<style scoped>
.link { padding: 18px 20px; }
h2 { margin-bottom: 8px; }
.off { margin-top: 10px; min-height: 40px; font-size: 14px; }
dl { margin: 0; font-size: 14px; }
dl div { display: flex; justify-content: space-between; gap: 12px; padding: 8px 0; border-bottom: 1px solid var(--line); }
dl div:last-child { border-bottom: 0; }
dt { color: var(--text-2); }
dd { margin: 0; text-align: right; }
.ok { color: var(--ok); font-weight: 600; }
.warn { color: var(--warn); }
.err { color: var(--err); }
</style>
