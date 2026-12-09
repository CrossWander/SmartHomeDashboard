<script setup lang="ts">
// «Налаштування» of the site, in the top menu: the scenarios and what is the same for every station — the DTEK queue,
// the flow view, the wall screen, the backup. A station's own settings stay on its page (SettingsView).
import { computed, ref } from 'vue'
import { version } from '../../package.json'
import { makeBackup, parseBackup, restoreBackup } from '../devices/core/backup'
import { stamp } from '../devices/core/history'
import { clock } from '../devices/core/runway'
import { useSchedule, validQueue } from '../devices/core/schedule'
import ScenariosView from './ScenariosView.vue'
import { FLOW_VIEWS, flowView } from './flowView'

defineProps<{ mode: 'simple' | 'detail' }>()

// The DTEK queue: «Світло за графіком о» fills itself from its schedule while nothing is typed there.
const schedule = useSchedule()
const queue = computed({ get: () => schedule.queue.value, set: (v: string) => (schedule.queue.value = validQueue(v) ?? '') })
const scheduleNote = computed(() => {
  const { queue: q, state: s, fetched: f } = schedule
  if (!q.value) return ''
  if (s.value === 'no-queue') return `У графіку ДнЕМ немає черги ${q.value}.`
  if (s.value === 'error')
    return f.value ? `Не вдалося оновити графік — беру збережений від ${clock(new Date(f.value))}. Спробую знову за 15 хв.` : 'Не вдалося завантажити графік. Спробую знову за 15 хв.'
  return f.value ? `Графік оновлено о ${clock(new Date(f.value))}.` : 'Завантажую графік…'
})

// A backup of all the site keeps in this browser. Restoring replaces it and reloads, so every page reads it afresh.
const backupNote = ref('')
const fileInput = ref<HTMLInputElement>()
const WHEN = new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })
async function saveBackup() {
  try {
    const url = URL.createObjectURL(new Blob([JSON.stringify(await makeBackup(Date.now()))], { type: 'application/json' }))
    Object.assign(document.createElement('a'), { href: url, download: `smd-backup-${stamp(Date.now()).slice(0, 10)}.json` }).click()
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
    backupNote.value = ''
  } catch {
    backupNote.value = 'Не вдалося зібрати копію: браузер не дав прочитати збережене.'
  }
}
async function restore(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = '' // the same file can be picked again
  if (!file) return
  const b = parseBackup(await file.text())
  if (!b) return void (backupNote.value = 'Це не резервна копія сайту — нічого не змінено.')
  if (!confirm(`Замінити всі дані сайту даними з копії від ${WHEN.format(b.saved)}? Поточні буде втрачено.`)) return
  try {
    await restoreBackup(b)
    location.reload()
  } catch {
    backupNote.value = 'Не вдалося відновити: браузер не дав записати дані.'
  }
}
</script>

<template>
  <div class="stack">
    <ScenariosView :mode="mode" />

    <section class="card stack">
      <h2><label for="queue">Черга відключень ДТЕК</label></h2>
      <input id="queue" v-model.lazy="queue" class="name queue" type="text" inputmode="decimal" maxlength="5" placeholder="напр. 14.1" />
      <p class="note">
        Дніпро, ДнЕМ. Поки час «Світло за графіком о» не введено вручну, сайт бере його з графіка цієї черги; введений вручну
        головніший. Графік — з відкритого агрегатора на GitHub (chaichuk/UA-power-outages-monitor): це той самий файл для всіх,
        тож ваша черга нікуди не передається. Порожнє поле — без графіка.
      </p>
      <p v-if="scheduleNote" class="note" :class="{ error: schedule.state.value === 'error' || schedule.state.value === 'no-queue' }">{{ scheduleNote }}</p>
    </section>

    <section class="card stack">
      <h2>Схема потоків енергії</h2>
      <p class="muted">Як показати в огляді станції, звідки приходить і куди йде енергія: схемою або просто текстом. Для всіх станцій.</p>
      <div class="seg" role="group" aria-label="Схема потоків енергії">
        <button v-for="v in FLOW_VIEWS" :key="v.id" type="button" :aria-pressed="flowView === v.id" @click="flowView = v.id">{{ v.label }}</button>
      </div>
    </section>

    <section class="card stack">
      <h2>Настінний екран</h2>
      <p class="muted">
        Для старого телефона чи планшета на стіні: крупно — чи є світло, заряд і до скількох вистачить. Екран не гасне, а поки
        сторінка відкрита, працюють і сценарії.
      </p>
      <div><a class="secondary" href="#wall">Відкрити настінний екран</a></div>
    </section>

    <section class="card stack">
      <h2>Резервна копія</h2>
      <p class="muted">
        Усе, що сайт зберігає в цьому браузері, одним файлом: історія за тиждень, запис регістрів, цикли батареї, назви станцій,
        черга, сценарії — для всіх станцій. Щоб перенести на інший пристрій або повернути, якщо дані браузера очистять.
      </p>
      <div class="buttons">
        <button type="button" @click="saveBackup">Зберегти копію</button>
        <button type="button" class="ghost" @click="fileInput?.click()">Відновити з файлу</button>
      </div>
      <input ref="fileInput" type="file" accept=".json,application/json" hidden @change="restore" />
      <p v-if="backupNote" class="note error">{{ backupNote }}</p>
    </section>

    <section class="card stack">
      <h2>Про застосунок</h2>
      <p class="muted">
        SmartHomeDashboard {{ version }} ·
        <a href="https://github.com/CrossWander/SmartHomeDashboard" target="_blank" rel="noopener">код на GitHub</a><br />
        Сайт лише читає дані й нічого не надсилає станції.
      </p>
    </section>
  </div>
</template>

<style scoped>
h2 { font-size: 18px; }
p { margin: 0; }
.error { color: var(--err); }
.name { width: 100%; max-width: 420px; min-height: 48px; padding: 0 14px; border-radius: 10px; border: 1px solid #333842; background: var(--bg); color: var(--text); font: 600 17px var(--display); }
.queue { max-width: 160px; }
.buttons { display: flex; flex-wrap: wrap; gap: 10px; }
</style>
