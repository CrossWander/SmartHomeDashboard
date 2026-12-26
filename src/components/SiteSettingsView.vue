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
import { lang, LANGS, locale, setLang } from '../i18n/lang'
import { tr } from '../i18n/tr'

defineProps<{ mode: 'simple' | 'detail' }>()

// The DTEK queue: «Світло за графіком о» fills itself from its schedule while nothing is typed there.
const schedule = useSchedule()
const queue = computed({ get: () => schedule.queue.value, set: (v: string) => (schedule.queue.value = validQueue(v) ?? '') })
const scheduleNote = computed(() => {
  const { queue: q, state: s, fetched: f } = schedule
  if (!q.value) return ''
  if (s.value === 'no-queue') return tr`У графіку ДнЕМ немає черги ${q.value}.`
  if (s.value === 'emergency' && f.value) return tr`ДТЕК оголосив екстрені відключення — на ці дні графіка немає. Перевірено о ${clock(new Date(f.value))}.`
  if (s.value === 'error')
    return f.value ? tr`Не вдалося оновити графік — беру збережений від ${clock(new Date(f.value))}. Спробую знову за 15 хв.` : tr`Не вдалося завантажити графік. Спробую знову за 15 хв.`
  return f.value ? tr`Графік оновлено о ${clock(new Date(f.value))}.` : tr`Завантажую графік…`
})

// A backup of all the site keeps in this browser. Restoring replaces it and reloads, so every page reads it afresh.
const langLost = ref(false)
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
    backupNote.value = tr`Не вдалося зібрати копію: браузер не дав прочитати збережене.`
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
  if (!b) return void (backupNote.value = tr`Це не резервна копія сайту — нічого не змінено.`)
  if (!confirm(tr`Замінити всі дані сайту даними з копії від ${WHEN.format(b.saved)}? Поточні буде втрачено.`)) return
  try {
    await restoreBackup(b)
    location.reload()
  } catch {
    backupNote.value = tr`Не вдалося відновити: браузер не дав записати дані.`
  }
}
</script>

<template>
  <div class="stack">
    <ScenariosView :mode="mode" />

    <section class="card stack">
      <h2><label for="queue">{{ tr`Черга відключень ДТЕК` }}</label></h2>
      <input id="queue" v-model.lazy="queue" class="name queue" type="text" inputmode="decimal" maxlength="5" :placeholder="tr`напр. 14.1`" />
      <p class="note">
        {{ tr`Дніпро, ДнЕМ. Поки час «Світло за графіком о» не введено вручну, сайт бере його з графіка цієї черги; введений вручну
        головніший. Графік — з відкритого агрегатора на GitHub (chaichuk/UA-power-outages-monitor): це той самий файл для всіх,
        тож ваша черга нікуди не передається. Порожнє поле — без графіка.` }}
      </p>
      <p v-if="scheduleNote" class="note" :class="{ error: schedule.state.value === 'error' || schedule.state.value === 'no-queue' }">{{ scheduleNote }}</p>
    </section>

    <section class="card stack">
      <h2>{{ tr`Тема` }}</h2>
      <p class="muted">{{ tr`Світла чи темна, або як у системі телефона чи комп’ютера. Лише для цього пристрою.` }}</p>
      <div class="seg" role="group" :aria-label="tr`Тема`">
        <button v-for="t in THEMES" :key="t.id" type="button" :aria-pressed="theme === t.id" @click="theme = t.id">{{ t.label }}</button>
      </div>
    </section>

    <section class="card stack">
      <h2>{{ tr`Мова · Language` }}</h2>
      <p class="muted">{{ tr`Лише для цього пристрою. Сторінка перезавантажиться: станцію, можливо, доведеться підключити знову.` }}</p>
      <div class="seg langs" role="group" :aria-label="tr`Мова · Language`">
        <button v-for="l in LANGS" :key="l.id" type="button" :lang="l.id" :aria-pressed="lang === l.id" @click="langLost = !setLang(l.id)">{{ l.name }}</button>
      </div>
      <p v-if="langLost" class="error" role="alert">{{ tr`Браузер не дає сайту зберегти вибір, тому мова не змінилася.` }}</p>
    </section>

    <section class="card stack">
      <h2>{{ tr`Схема потоків енергії` }}</h2>
      <p class="muted">{{ tr`Як показати в огляді станції, звідки приходить і куди йде енергія: схемою або просто текстом. Для всіх станцій.` }}</p>
      <div class="seg many" role="group" :aria-label="tr`Схема потоків енергії`">
        <button v-for="v in FLOW_VIEWS" :key="v.id" type="button" :aria-pressed="flowView === v.id" @click="flowView = v.id">{{ v.label }}</button>
      </div>
    </section>

    <section class="card stack">
      <h2>{{ tr`Настінний екран` }}</h2>
      <p class="muted">
        {{ tr`Для старого телефона чи планшета на стіні: крупно — чи є світло, заряд і до скількох вистачить. Екран не гасне, а поки
        сторінка відкрита, працюють і сценарії.` }}
      </p>
      <div><a class="secondary" href="#wall">{{ tr`Відкрити настінний екран` }}</a></div>
    </section>

    <section class="card stack">
      <h2>{{ tr`Перенести на інший пристрій` }}</h2>
      <p class="muted">
        {{ tr`Ті самі сценарії, черга, тариф, назви станцій, вигляд схеми й режим — на телефоні чи іншому комп’ютері: відскануйте
        QR-код камерою або відкрийте посилання там. Історія лишається тут, а станцію на новому пристрої треба один раз вибрати
        в списку Bluetooth.` }}
      </p>
      <div class="buttons">
        <button type="button" @click="showQr">{{ qr ? tr`Оновити QR-код` : tr`Показати QR-код` }}</button>
        <button type="button" class="ghost" @click="copyLink">{{ copied ? tr`Скопійовано` : tr`Скопіювати посилання` }}</button>
      </div>
      <div v-if="qr" class="qr" role="img" :aria-label="tr`QR-код з налаштуваннями`" v-html="qr"></div>
      <p v-if="local" class="note">
        {{ tr`Сайт відкрито з ${host} — телефон за таким посиланням його не відкриє. Запрацює, коли сайт буде
        опубліковано; поки що — між браузерами цього комп’ютера.` }}
      </p>
    </section>


    <section class="card stack">
      <h2>{{ tr`Резервна копія` }}</h2>
      <p class="muted">
        {{ tr`Усе, що сайт зберігає в цьому браузері, одним файлом: історія за тиждень, запис регістрів, цикли батареї, назви станцій,
        черга, сценарії — для всіх станцій. Щоб перенести на інший пристрій або повернути, якщо дані браузера очистять. Ключа
        Telegram-бота у файлі немає: на новому пристрої Telegram підключають знову.` }}
      </p>
      <div class="buttons">
        <button type="button" @click="saveBackup">{{ tr`Зберегти копію` }}</button>
        <button type="button" class="ghost" @click="fileInput?.click()">{{ tr`Відновити з файлу` }}</button>
      </div>
      <input ref="fileInput" type="file" accept=".json,application/json" hidden @change="restore" />
      <p v-if="backupNote" class="note error">{{ backupNote }}</p>
    </section>

    <section class="card stack">
      <h2>{{ tr`Про застосунок` }}</h2>
      <p class="muted">
        SmartHomeDashboard {{ version }} ·
        <a href="https://github.com/CrossWander/SmartHomeDashboard" target="_blank" rel="noopener">{{ tr`код на GitHub` }}</a><br />
        {{ tr`Сайт лише читає дані й нічого не надсилає станції.` }}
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
/* On a small phone these words need the buttons' own room, the ones of the theme in Russian too. */
@media (max-width: 374px) { .langs button, .seg:lang(ru) button { padding: 0 5px; } }
.buttons { display: flex; flex-wrap: wrap; gap: 10px; }
/* Black on white whatever the theme: a camera reads it so. */
.qr { width: 260px; max-width: 100%; padding: 8px; border-radius: 12px; background: #fff; }
.qr :deep(svg) { display: block; width: 100%; height: auto; }
</style>
