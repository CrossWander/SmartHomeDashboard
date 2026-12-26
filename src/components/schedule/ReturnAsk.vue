<script setup lang="ts">
// An outage off the schedule: the stations see it at once, but when the light is back only DTEK says, by the address, and
// lets no other site read it. So: its page to look at, and a field for the time it promises, which the forecast then counts
// to. The same time as «Світло за графіком о» of the station's page. The slot: what the card has not said itself.
import { computed } from 'vue'
import { returnClock, setReturnClock } from '../../devices/core/powerReturn'
import { tr } from '../../i18n/tr'

const props = defineProps<{ offPlan: boolean; now: number }>()
const at = computed({ get: () => returnClock(props.now), set: (v: string) => setReturnClock(v, Date.now()) })
</script>

<template>
  <div class="ask">
    <p v-if="offPlan"><slot /> <a href="https://www.dtek-dnem.com.ua/ua/shutdowns" target="_blank" rel="noopener">{{ tr`Причина й час — на сайті ДТЕК` }}</a></p>
    <label>{{ tr`Обіцяють повернути о` }} <input v-model="at" type="time" /></label>
  </div>
</template>

<style scoped>
.ask { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 20px; padding: 10px 14px; border-radius: 14px; background: var(--surface-3, var(--raised)); font-size: 14px; color: var(--text-2); }
p { flex: 1 1 240px; margin: 0; line-height: 1.45; }
a { font-weight: 600; }
label { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; }
.small { gap: 6px 12px; padding: 8px 12px; border-radius: 12px; font-size: 13px; }
input { min-height: 44px; padding: 0 12px; border: 1px solid var(--line-2); border-radius: 10px; background: var(--bg); color: var(--text); font: inherit; font-size: 16px; font-weight: 600; }
</style>
