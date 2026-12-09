<script setup lang="ts">
import { computed, ref } from 'vue'
import { version } from '../../package.json'
import { makeBackup, parseBackup, restoreBackup } from '../devices/core/backup'
import { stamp } from '../devices/core/history'
import { useStationName } from '../devices/core/name'
import { clock } from '../devices/core/runway'
import { useSchedule, validQueue } from '../devices/core/schedule'
import { askPermission, permission } from '../devices/core/scenarios'
import { useStation, useStations } from '../devices/core/stations'
import StationSettingsList from './StationSettingsList.vue'
import { FLOW_VIEWS, flowView } from './flowView'
import ConnectionLog from './ConnectionLog.vue'

const st = useStation()
const { driver, id, settings, deviceName, state, disconnect } = st
// Saved on leaving the field (lazy): while it is being cleared it must not jump back to the model's name.
const name = useStationName(deviceName, driver.model)

// The same permission as on the scenario pages: allowed here, they see it at once.
const supported = permission.value !== 'unsupported'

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

// Forgets the station and all it has stored here; the station itself is not touched.
const { remove } = useStations()
function forget() {
  if (!confirm(`Прибрати «${name.value}» з сайту разом з її історією?`)) return
  remove(st)
  location.hash = ''
}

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
    <section class="card stack">
      <h2><label for="station-name">Назва станції</label></h2>
      <input id="station-name" v-model.lazy="name" class="name" type="text" maxlength="40" :placeholder="driver.model" />
      <p class="note">
        Так станцію підписано на сайті й у сповіщеннях. Сама станція модель не повідомляє — лише Bluetooth-ім’я{{ deviceName ? ` ${deviceName}` : '' }}.
        Порожнє поле — знову «{{ driver.model }}».
      </p>
    </section>

    <section class="card stack">
      <h2>Підключення</h2>
      <p class="muted">
        {{ deviceName ? `Станція: ${deviceName}.` : 'Станцію ще не підключали.' }}
        Якщо зв’язок пропаде, сайт сам перепідключиться, поки станцію не відключити тут.
      </p>
      <div class="share">
        <div>
          <div class="share-t">Не тримати станцію</div>
          <p class="note">
            Сайт підключатиметься раз на хвилину, лише щоб прочитати дані, — між читаннями Bluetooth станції вільний для BrightEMS.
            Якщо BrightEMS саме підключений, сайт спробує знову за хвилину.
          </p>
        </div>
        <button type="button" class="switch" role="switch" :aria-checked="st.share.value" aria-label="Не тримати станцію" @click="st.share.value = !st.share.value"></button>
      </div>
      <div v-if="state === 'connected' || state === 'reconnecting'"><button class="ghost" @click="disconnect()">Відключити станцію</button></div>
      <ConnectionLog />
    </section>

    <section class="card stack">
      <h2>Сповіщення</h2>
      <p v-if="!supported" class="muted">Цей браузер не показує сповіщень.</p>
      <template v-else>
        <div v-if="permission === 'default'"><button @click="askPermission">Дозволити сповіщення</button></div>
        <p v-else-if="permission === 'denied'" class="error">Сповіщення заборонені — дозвольте їх у налаштуваннях сайту в браузері.</p>
        <p class="muted">Коли і про що сповіщати — у розділі <a href="#scenarios">«Сценарії»</a>, там і ваші попередні налаштування.</p>
      </template>
      <p class="note">Працюють, лише поки сайт відкритий.</p>
    </section>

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
      <h2>Налаштування станції · лише перегляд</h2>
      <StationSettingsList :settings="settings" />
      <p class="note">Змінити їх можна в застосунку BrightEMS — сайт навмисно нічого не записує в станцію.</p>
    </section>

    <section v-if="id" class="card stack">
      <h2>Прибрати станцію</h2>
      <p class="muted">Сайт забуде цю станцію: назву, історію за тиждень, запис регістрів і лічильник циклів. Саму станцію це не змінює — її можна додати знову.</p>
      <div><button class="ghost" @click="forget">Прибрати станцію</button></div>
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
.share { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; padding: 14px 0; border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); }
.share-t { font-weight: 600; }
.share .note { margin-top: 4px; font-size: 13px; line-height: 1.45; }
.name { width: 100%; max-width: 420px; min-height: 48px; padding: 0 14px; border-radius: 10px; border: 1px solid #333842; background: var(--bg); color: var(--text); font: 600 17px var(--display); }
.queue { max-width: 160px; }
.buttons { display: flex; flex-wrap: wrap; gap: 10px; }
</style>
