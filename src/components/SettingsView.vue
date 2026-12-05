<script setup lang="ts">
import { version } from '../../package.json'
import { useStationName } from '../devices/core/name'
import { askPermission, permission } from '../devices/core/scenarios'
import { useStation, useStations } from '../devices/core/stations'
import StationSettingsList from './StationSettingsList.vue'
import ConnectionLog from './ConnectionLog.vue'

const st = useStation()
const { driver, id, settings, deviceName, state, disconnect } = st
// Saved on leaving the field (lazy): while it is being cleared it must not jump back to the model's name.
const name = useStationName(deviceName, driver.model)

// The same permission as on the scenario pages: allowed here, they see it at once.
const supported = permission.value !== 'unsupported'

// Forgets the station and all it has stored here; the station itself is not touched.
const { remove } = useStations()
function forget() {
  if (!confirm(`Прибрати «${name.value}» з сайту разом з її історією?`)) return
  remove(st)
  location.hash = ''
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
</style>
