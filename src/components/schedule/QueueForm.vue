<script setup lang="ts">
// The queue of the house, asked for in the card itself: the user did not find it in «Налаштування». With a queue it is the
// same field with the queue in it, closed by saving or cancelling.
import { ref, useId } from 'vue'
import { useSchedule, validQueue } from '../../devices/core/schedule'
import { tr } from '../../i18n/tr'

const emit = defineEmits<{ close: [] }>()
const { queue } = useSchedule()
const id = useId()
const typed = ref(queue.value)
const wrong = ref(false)
function save() {
  const q = validQueue(typed.value)
  wrong.value = !q
  if (!q) return
  queue.value = q
  emit('close')
}
</script>

<template>
  <p v-if="!queue" class="ask">{{ tr`Вкажіть свою чергу — тут з’явиться світло по годинах на сьогодні й завтра, а сайт сам підставлятиме, коли повернеться світло і чи вистачить заряду станції.` }}</p>
  <form class="row" @submit.prevent="save">
    <label :for="id" class="muted">{{ tr`Черга` }}</label>
    <input :id="id" v-model="typed" type="text" inputmode="decimal" maxlength="5" :placeholder="tr`напр. 14.1`" :aria-invalid="wrong" />
    <button type="submit">{{ queue ? tr`Зберегти` : tr`Показати графік` }}</button>
    <button v-if="queue" type="button" class="ghost" @click="emit('close')">{{ tr`Скасувати` }}</button>
    <a href="https://www.dtek-dnem.com.ua/ua/shutdowns" target="_blank" rel="noopener">{{ tr`Як дізнатися свою чергу` }}</a>
  </form>
  <p v-if="wrong" class="foot warn">{{ tr`Черга записується так: 14.1 — номер, крапка, підчерга.` }}</p>
  <p v-if="!queue" class="foot">{{ tr`Дніпро, ДнЕМ. Графік береться з відкритого джерела, ваша черга лишається в цьому браузері.` }}</p>
</template>

<style scoped>
.ask { margin: 0; max-width: 760px; font-size: 15px; color: var(--text-2); }
.row { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
.row input { width: 140px; min-height: 44px; padding: 0 14px; border-radius: 10px; border: 1px solid var(--line-2); background: var(--bg); color: var(--text); font: 600 17px var(--display); }
.row a { display: inline-flex; align-items: center; min-height: 44px; font-size: 14px; font-weight: 600; text-decoration: none; }
.foot { margin: 0; font-size: 13px; line-height: 1.5; color: var(--muted); }
.foot.warn { color: var(--warn); }
</style>
