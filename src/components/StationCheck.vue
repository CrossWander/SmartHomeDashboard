<script setup lang="ts">
// «Це ваша станція?» after the browser's list: every F2400 calls itself «POWER-0084», so a neighbour's is picked as
// easily as one's own. The charge on the station's screen tells them apart; until the answer nothing is recorded.
import { onMounted, ref } from 'vue'
import type { asking } from '../devices/core/station'
import { tr } from '../i18n/tr'

defineProps<{ q: NonNullable<typeof asking.value> }>()
const box = ref<HTMLDialogElement>()
onMounted(() => box.value?.showModal?.()) // modal: the page behind waits for the answer
</script>

<template>
  <dialog ref="box" class="check" aria-labelledby="check-h" @cancel.prevent="q.answer(false)">
    <h2 id="check-h">{{ tr`Це ваша станція?` }}</h2>
    <p v-if="q.other">{{ tr`Це не та` }} <span>{{ q.name }}</span>{{ tr`, що підключалась тут раніше.` }}</p>
    <p v-else>{{ tr`У станцій цієї моделі однакове ім’я` }} <span>{{ q.name }}</span>{{ tr`, тож у списку буває й сусідська.` }}</p>
    <p class="now"><b>{{ Math.round(q.soc) }} %</b> · <span>{{ tr`отримує ${q.inW} W` }}</span> · <span>{{ tr`віддає ${q.outW} W` }}</span></p>
    <p>{{ tr`Стільки ж зараз на екрані вашої станції?` }}</p>
    <div class="row">
      <button type="button" @click="q.answer(true)">{{ tr`Так, це моя` }}</button>
      <button type="button" class="ghost" @click="q.answer(false)">{{ tr`Ні, інша` }}</button>
    </div>
  </dialog>
</template>

<style scoped>
.check { max-width: 420px; padding: 24px; border: 1px solid var(--line); border-radius: 16px; background: var(--surface-solid); color: var(--text); }
.check::backdrop { background: rgba(0, 0, 0, 0.55); }
h2 { margin: 0 0 10px; }
p { margin: 0 0 12px; line-height: 1.45; color: var(--text-2); }
p span { white-space: nowrap; }
.now { font-size: 18px; color: var(--text); }
.now b { font-size: 28px; }
.row { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 18px; }
</style>
