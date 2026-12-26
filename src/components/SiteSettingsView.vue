<script setup lang="ts">
// «Налаштування» of the site, in the top menu: the scenarios and what is the same for every station — the DTEK queue,
// the flow view, the wall screen, the backup. A station's own settings stay on its page (SettingsView).
import { computed, ref } from 'vue'
import { version } from '../../package.json'
import { makeBackup, parseBackup, restoreBackup } from '../devices/core/backup'
import { stamp } from '../devices/core/history'
import { clock } from '../devices/core/runway'
import { useSchedule, validQueue } from '../devices/core/schedule'
import { settingsLink } from '../devices/core/transfer'
import { renderSVG } from 'uqr'
import ScenariosView from './ScenariosView.vue'
import { FLOW_VIEWS, flowView } from './flowView'
import { THEMES, theme } from './theme'
import { locale } from '../i18n/lang'

defineProps<{ mode: 'simple' | 'detail' }>()

// The DTEK queue: «Світло за графіком о» fills itself from its schedule while nothing is typed there.
const schedule = useSchedule()
const queue = computed({ get: () => schedule.queue.value, set: (v: string) => (schedule.queue.value = validQueue(v) ?? '') })
const scheduleNote = computed(() => {
  const { queue: q, state: s, fetched: f } = schedule
  if (!q.value) return ''
  if (s.value === 'no-queue') return `У графіку ДнЕМ немає черги ${q.value}.`
  if (s.value === 'emergency' && f.value) return `ДТЕК оголосив екстрені відключення — на ці дні графіка немає. Перевірено о ${clock(new Date(f.value))}.`
  if (s.value === 'error')
    return f.value ? `Не вдалося оновити графік — беру збережений від ${clock(new Date(f.value))}. Спробую знову за 15 хв.` : 'Не вдалося завантажити графік. Спробую знову за 15 хв.'
  return f.value ? `Графік оновлено о ${clock(new Date(f.value))}.` : 'Завантажую графік…'
})

// A backup of all the site keeps in this browser. Restoring replaces it and reloads, so every page reads it afresh.
const backupNote = ref('')
const fileInput = ref<HTMLInputElement>()
const WHEN = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })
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
// The settings to another device: a QR code for the phone's camera, or the link itself. Made when asked, so it has the
// settings as they are now. From localhost the phone cannot open it.
const base = `${location.origin}${location.pathname}`
const host = location.host
const local = ['localhost', '127.0.0.1'].includes(location.hostname)
const qr = ref('')
const copied = ref(false)
async function showQr() {
  qr.value = renderSVG(await settingsLink(base), { border: 2 })
}
async function copyLink() {
  await navigator.clipboard.writeText(await settingsLink(base))
  copied.value = true
  setTimeout(() => (copied.value = false), 2000)
}

async function restore(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = '' // the same file can be picked again
  if (!file) return
  // A copy is a few MB a station (a week of raw minutes); a video picked by mistake would be read whole into memory first.
  const b = file.size < 100_000_000 ? parseBackup(await file.text()) : null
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
      <h2>Тема</h2>
      <p class="muted">Світла чи темна, або як у системі телефона чи комп’ютера. Лише для цього пристрою.</p>
      <div class="seg" role="group" aria-label="Тема">
        <button v-for="t in THEMES" :key="t.id" type="button" :aria-pressed="theme === t.id" @click="theme = t.id">{{ t.label }}</button>
      </div>
    </section>

    <section class="card stack">
      <h2>Схема потоків енергії</h2>
      <p class="muted">Як показати в огляді станції, звідки приходить і куди йде енергія: схемою або просто текстом. Для всіх станцій.</p>
      <div class="seg many" role="group" aria-label="Схема потоків енергії">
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
      <h2>Перенести на інший пристрій</h2>
      <p class="muted">
        Ті самі сценарії, черга, тариф, назви станцій, вигляд схеми й режим — на телефоні чи іншому комп’ютері: відскануйте
        QR-код камерою або відкрийте посилання там. Історія лишається тут, а станцію на новому пристрої треба один раз вибрати
        в списку Bluetooth.
      </p>
      <div class="buttons">
        <button type="button" @click="showQr">{{ qr ? 'Оновити QR-код' : 'Показати QR-код' }}</button>
        <button type="button" class="ghost" @click="copyLink">{{ copied ? 'Скопійовано' : 'Скопіювати посилання' }}</button>
      </div>
      <div v-if="qr" class="qr" role="img" aria-label="QR-код з налаштуваннями" v-html="qr"></div>
      <p v-if="local" class="note">
        Сайт відкрито з {{ host }} — телефон за таким посиланням його не відкриє. Запрацює, коли сайт буде
        опубліковано; поки що — між браузерами цього комп’ютера.
      </p>
    </section>


    <section class="card stack">
      <h2>Резервна копія</h2>
      <p class="muted">
        Усе, що сайт зберігає в цьому браузері, одним файлом: історія за тиждень, запис регістрів, цикли батареї, назви станцій,
        черга, сценарії — для всіх станцій. Щоб перенести на інший пристрій або повернути, якщо дані браузера очистять. Ключа
        Telegram-бота у файлі немає: на новому пристрої Telegram підключають знову.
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
.name { width: 100%; max-width: 420px; min-height: 48px; padding: 0 14px; border-radius: 10px; border: 1px solid var(--line-2); background: var(--bg); color: var(--text); font: 600 17px var(--display); }
.queue { max-width: 160px; }
.buttons { display: flex; flex-wrap: wrap; gap: 10px; }
/* Black on white whatever the theme: a camera reads it so. */
.qr { width: 260px; max-width: 100%; padding: 8px; border-radius: 12px; background: #fff; }
.qr :deep(svg) { display: block; width: 100%; height: auto; }
</style>
