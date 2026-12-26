<script setup lang="ts">
// A station's own «Налаштування»: its name, the connection, its settings as read, forgetting it. What is the same for
// every station is on the site's «Налаштування» (SiteSettingsView).
import { useStationName } from '../devices/core/name'
import { useStation, useStations } from '../devices/core/stations'
import StationSettingsList from './StationSettingsList.vue'
import ConnectionLog from './ConnectionLog.vue'
import { tr } from '../i18n/tr'

const st = useStation()
const { driver, id, settings, deviceName, mac, state, disconnect } = st
// Saved on leaving the field (lazy): while it is being cleared it must not jump back to the model's name.
const name = useStationName(deviceName, driver.model)

// Forgets the station and all it has stored here; the station itself is not touched.
const { remove } = useStations()
function forget() {
  if (!confirm(tr`Прибрати «${name.value}» з сайту разом з її історією?`)) return
  remove(st)
  location.hash = ''
}
function unbind() {
  if (confirm(tr`Відв’язати станцію ${deviceName.value}? Сайт відключиться й наступного разу спитає, котра з ${deviceName.value} ваша.`)) st.unbind()
}
</script>

<template>
  <div class="stack">
    <section class="card stack">
      <h2><label for="station-name">{{ tr`Назва станції` }}</label></h2>
      <!-- Names are kept by the station's Bluetooth name: before the first connect there is none to keep one under. -->
      <input id="station-name" v-model.lazy="name" class="name" type="text" maxlength="40" :placeholder="driver.model" :disabled="!id" />
      <p v-if="!id" class="note">{{ tr`Назву можна дати після першого підключення станції.` }}</p>
      <p v-else class="note">
        {{ tr`Так станцію підписано на сайті й у сповіщеннях.` }}
        {{ deviceName ? tr`Сама станція модель не повідомляє — лише Bluetooth-ім’я ${deviceName}.` : tr`Сама станція модель не повідомляє — лише Bluetooth-ім’я.` }}
        {{ tr`Порожнє поле — знову «${driver.model}».` }}
      </p>
    </section>

    <section class="card stack">
      <h2>{{ tr`Підключення` }}</h2>
      <p class="muted">
        {{ deviceName ? tr`Станція: ${deviceName}.` : tr`Станцію ще не підключали.` }}
        {{ tr`Якщо зв’язок пропаде, сайт сам перепідключиться, поки станцію не відключити тут.` }}
      </p>
      <div class="share">
        <div>
          <div class="share-t">{{ tr`Не тримати станцію` }}</div>
          <p class="note">
            {{ tr`Сайт підключатиметься раз на хвилину, лише щоб прочитати дані, — між читаннями Bluetooth станції вільний для BrightEMS.
            Якщо BrightEMS саме підключений, сайт спробує знову за хвилину.` }}
          </p>
        </div>
        <button type="button" class="switch" role="switch" :aria-checked="st.share.value" :aria-label="tr`Не тримати станцію`" @click="st.share.value = !st.share.value"></button>
      </div>
      <div v-if="id" class="share bind">
        <div>
          <div v-if="mac" class="share-t">{{ tr`Ваша станція:` }} <span>MAC {{ mac }}</span></div>
          <div v-else class="share-t">{{ tr`MAC станції ще не відомий` }}</div>
          <p class="note">
            {{ tr`У станцій цієї моделі однакове ім’я ${id}, тож сайт відрізняє вашу за MAC і до сусідської не підключиться.
            Відв’яжіть, якщо станцію замінили або вибрали не ту: наступного разу сайт спитає ще раз.` }}
          </p>
        </div>
        <button type="button" class="ghost" @click="unbind">{{ tr`Відв’язати` }}</button>
      </div>
      <div v-if="state === 'connected' || state === 'reconnecting'"><button class="ghost" @click="disconnect()">{{ tr`Відключити станцію` }}</button></div>
      <ConnectionLog />
    </section>

    <section class="card stack">
      <h2>{{ tr`Налаштування станції · лише перегляд` }}</h2>
      <StationSettingsList :settings="settings" />
      <p class="note">{{ tr`Змінити їх можна в застосунку BrightEMS — сайт навмисно нічого не записує в станцію.` }}</p>
    </section>

    <section v-if="id" class="card stack">
      <h2>{{ tr`Прибрати станцію` }}</h2>
      <p class="muted">{{ tr`Сайт забуде цю станцію: назву, історію за тиждень, запис регістрів і лічильник циклів. Саму станцію це не змінює — її можна додати знову.` }}</p>
      <div><button class="ghost" @click="forget">{{ tr`Прибрати станцію` }}</button></div>
    </section>

  </div>
</template>

<style scoped>
h2 { font-size: 18px; }
p { margin: 0; }
.share + .share { border-top: 0; padding-top: 0; }
/* A phone: the button under the text, not squeezing it into a column. */
.bind { flex-wrap: wrap; }
.bind > div { flex: 1 1 260px; }
.bind span { white-space: nowrap; }
.share { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; padding: 14px 0; border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); }
.share-t { font-weight: 600; }
.share .note { margin-top: 4px; font-size: 13px; line-height: 1.45; }
.name { width: 100%; max-width: 420px; min-height: 48px; padding: 0 14px; border-radius: 10px; border: 1px solid var(--line-2); background: var(--bg); color: var(--text); font: 600 17px var(--display); }
</style>
