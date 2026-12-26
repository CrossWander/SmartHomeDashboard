<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useStation } from '../devices/core/stations'
import { tr } from '../i18n/tr'

const { id, state, deviceName, lastUpdate, lastError, waiting, remembers, support, connect, disconnect } = useStation()

const now = ref(Date.now())
let tick = 0
onMounted(() => (tick = window.setInterval(() => (now.value = Date.now()), 1000)))
onUnmounted(() => clearInterval(tick))

const ago = computed(() => {
  if (lastUpdate.value === null) return ''
  const s = Math.max(0, Math.round((now.value - lastUpdate.value) / 1000))
  return s < 60 ? tr`${s} с` : tr`${Math.floor(s / 60)} хв`
})
</script>

<template>
  <section class="bar" role="status" aria-live="polite">
    <template v-if="state === 'unsupported'">
      <span class="msg"><i class="dot err" aria-hidden="true"></i>
        <template v-if="support === 'insecure'">{{ tr`Bluetooth працює лише через https.` }}</template>
        <template v-else>{{ tr`Цей браузер не вміє Bluetooth. Відкрийте сайт у Chrome або Edge (комп’ютер, Android) чи в Bluefy (iPhone).` }}</template>
      </span>
    </template>

    <template v-else-if="state === 'idle'">
      <div class="msg-col">
        <template v-if="waiting">
          <b>{{ tr`Чекаю станцію ${deviceName}` }}</b>
          <span class="note">{{ tr`Підключусь сама, щойно ви її ввімкнете або піднесете ближче.` }}</span>
        </template>
        <b v-else>{{ id === null ? tr`Станцій ще немає` : tr`Станцію не підключено` }}</b>
        <span class="note">{{ tr`Закрийте застосунок станції — вона тримає лише одне підключення.` }}</span>
        <span v-if="remembers === false" class="note">{{ tr`Щоб сайт сам підключався до станції, увімкніть у Chrome` }} <code>chrome://flags/#enable-web-bluetooth-new-permissions-backend</code> {{ tr`(Enabled) і перезапустіть браузер.` }}</span>
        <span v-if="lastError" class="error">{{ lastError }}</span>
      </div>
      <div class="actions">
        <button @click="connect()">{{ id === null ? tr`Додати станцію` : tr`Підключити станцію` }}</button>
        <button class="ghost" :title="tr`Якщо станції немає у списку — показати всі пристрої поруч`" @click="connect(true)">{{ tr`Не бачу станцію` }}</button>
      </div>
    </template>

    <span v-else-if="state === 'connecting'" class="msg"><i class="dot info" aria-hidden="true"></i>{{ tr`Підключення…` }}</span>

    <template v-else>
      <span class="msg"><i class="dot warn" aria-hidden="true"></i>{{ tr`Зв’язок втрачено — перепідключаюсь` }}<span v-if="ago" class="muted" aria-hidden="true">{{ ' ' }}{{ tr`· дані ${ago} тому` }}</span></span>
      <button class="ghost" @click="disconnect()">{{ tr`Відключити` }}</button>
    </template>
  </section>
</template>

<style scoped>
.bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; padding: 12px 16px; border-radius: 14px; background: var(--surface); border: 1px solid var(--line); font-size: 15px; }
.msg { display: inline-flex; align-items: center; gap: 8px; }
.msg-col { display: flex; flex-direction: column; gap: 2px; }
.dot { width: 10px; height: 10px; border-radius: 50%; flex: none; }
.dot.ok { background: var(--ok-fill); }
.dot.warn { background: var(--warn-fill); }
.dot.err { background: var(--err-fill); }
.dot.info { background: var(--info-fill); }
.error { font-size: 13px; color: var(--err); }
code { overflow-wrap: anywhere; }
.actions { display: flex; flex-wrap: wrap; gap: 8px; }
</style>
