<script setup lang="ts">
// "Сценарії": the notifications the site sends by itself, as a list of settings — a switch and a threshold
// per row, one "не частіше ніж" for all. Without Home Assistant a notification is the only action there is.
import { computed, ref } from 'vue'
import { useStationName } from '../devices/core/name'
import { askPermission, notify, permission, useScenarios } from '../devices/core/scenarios'
import { useStation } from '../devices/core/stations'
import ScenarioList from './ScenarioList.vue'
import TelegramCard from './TelegramCard.vue'

defineProps<{ mode: 'simple' | 'detail' }>()
const { rules } = useScenarios()
const { deviceName, driver } = useStation()
const name = useStationName(deviceName, driver.model)
const onCount = computed(() => rules.value.filter((r) => r.on).length)

// One limit for all rows, written to each.
const every = computed({ get: () => rules.value[0]?.everyMin ?? 30, set: (v: number) => rules.value.forEach((r) => (r.everyMin = v)) })
const everyOk = computed(() => typeof every.value === 'number' && every.value >= 0 && every.value <= 1440)

// To see that notifications arrive at all, without waiting for the light to go.
const tested = ref('')
async function test() {
  if (permission.value !== 'granted') {
    tested.value = 'Спершу дозвольте сповіщення.'
    return
  }
  // The browser may refuse (Android Chrome with no service worker yet): say why instead of «Надіслано».
  try {
    await notify(name.value, 'Пробне сповіщення — так виглядатимуть сповіщення сценаріїв', 'test')
    tested.value = 'Надіслано — перевірте, чи воно з’явилося.'
  } catch (e) {
    tested.value = `Браузер не показав сповіщення: ${(e as Error)?.message || e}`
  }
}
</script>

<template>
  <section class="block" aria-labelledby="scn-h">
    <div class="head">
      <div>
        <h2 id="scn-h">Сценарії · {{ onCount }} з {{ rules.length }} увімкнено</h2>
        <p class="sub">Сповіщення, які сайт надсилає сам, коли щось змінюється. Працюють, поки сайт відкритий і станцію підключено.</p>
      </div>
      <button type="button" class="ghost" @click="test">Надіслати пробне</button>
    </div>
    <p v-if="tested" class="sub" role="status">{{ tested }}</p>

    <!-- Without the permission nothing would arrive. -->
    <div v-if="permission !== 'granted'" class="card ask" role="status">
      <template v-if="permission === 'unsupported'">Цей браузер не показує сповіщень — сценарії нічого не зможуть надіслати.</template>
      <template v-else-if="permission === 'denied'">Сповіщення заборонені — дозвольте їх у налаштуваннях сайту в браузері, інакше сценарії нічого не надішлють.</template>
      <template v-else>
        <span>Дозвольте сповіщення, щоб сценарії могли їх надсилати.</span>
        <button type="button" @click="askPermission">Дозволити сповіщення</button>
      </template>
    </div>

    <ScenarioList :mode="mode">
      <div class="scn">
        <div class="every">
          <div class="t">
            <label for="scn-every">Не частіше ніж раз на</label>
            <span class="val"><input id="scn-every" v-model.number="every" type="number" min="0" max="1440" class="num" :aria-invalid="!everyOk" />хв</span>
          </div>
          <div class="st" :class="{ bad: !everyOk }">
            {{ everyOk ? 'Для кожного сповіщення окремо — щоб не сипались, коли світло мигає. 0 — без обмежень.' : 'Вкажіть число від 0 до 1440.' }}
          </div>
        </div>
      </div>
    </ScenarioList>

    <TelegramCard />

    <p class="sub">Вимкнути чи увімкнути бойлер, обігрівач, розетку — з’явиться з Home Assistant.</p>
  </section>
</template>

<style scoped>
.block { display: flex; flex-direction: column; gap: 12px; }
.head { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 12px; }
.sub { margin: 4px 0 0; font-size: 14px; color: var(--muted); line-height: 1.45; }
.ask { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; padding: 16px 18px; font-size: 14px; color: var(--text-2); }
.every { flex: 1; min-width: 0; }
.t { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; font-weight: 600; font-size: 15px; }
.val { display: inline-flex; align-items: center; gap: 8px; white-space: nowrap; }
.num { width: 76px; min-height: 40px; padding: 0 10px; border-radius: 10px; border: 1px solid var(--line-2); background: var(--bg); color: var(--text); font: 600 15px 'Inter Variable', sans-serif; }
.num[aria-invalid='true'] { border-color: var(--err); }
.st { margin-top: 4px; font-size: 13px; color: var(--muted); }
.st.bad { color: var(--err); }
</style>
