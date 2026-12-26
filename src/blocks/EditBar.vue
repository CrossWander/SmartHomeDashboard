<script setup lang="ts">
// The bar of edit mode, in place of the page's own: what to do with the blocks, and how to leave. It stays at the
// window's top as the page scrolls. On a phone the words go and «Повернути як було» is under the blocks (BlockGrid).
import { nextTick, onMounted, onUnmounted, ref } from 'vue'
import { adding, canReset, canUndo, resetEditing, stopEditing, undo } from './editing'
import { tr } from '../i18n/tr'

const done = ref<HTMLElement>()
onMounted(() => {
  done.value?.focus({ preventScroll: true })
  window.addEventListener('keydown', onKey)
})
onUnmounted(() => window.removeEventListener('keydown', onKey))

async function leave(save: boolean) {
  stopEditing(save)
  await nextTick()
  document.querySelector<HTMLElement>('.pencil')?.focus({ preventScroll: true }) // each skin's bar has its own
}
// By the letter, or by its place on a keyboard that writes no Latin (Ukrainian: «я»).
const isZ = (e: KeyboardEvent) => e.key.toLowerCase() === 'z' || (e.code === 'KeyZ' && !/^[a-z]$/i.test(e.key))
function onKey(e: KeyboardEvent) {
  if (adding.value || !(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || !isZ(e)) return
  if ((e.target as Element).closest?.('input, textarea, select')) return
  e.preventDefault()
  undo()
}
</script>

<template>
  <div class="ebar" role="toolbar" :aria-label="tr`Зміна розкладки`">
    <button type="button" class="plus" @click="adding = true"><span aria-hidden="true">+</span><span class="word">{{ tr`Додати блок` }}</span></button>
    <button type="button" :disabled="!canUndo" @click="undo">
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 5 3.5 9.5 8 14M4 9.5h10a6 6 0 0 1 0 12h-3" /></svg><span class="word">{{ tr`Крок назад` }}</span>
    </button>
    <button type="button" class="reset" :disabled="!canReset" @click="resetEditing">{{ tr`Повернути як було` }}</button>
    <button type="button" class="off" @click="leave(false)">{{ tr`Скасувати` }}</button>
    <button ref="done" type="button" class="done" @click="leave(true)">{{ tr`Готово` }}</button>
  </div>
</template>

<style scoped>
.ebar { position: sticky; top: 10px; z-index: 8; display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; padding: 6px; border-radius: 29px; background: var(--surface-solid); border: 1px solid var(--line-2); box-shadow: 0 10px 30px rgb(0 0 0 / 30%); }
button { display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-width: 44px; border-radius: 22px; background: transparent; color: var(--text-2); font-size: 14.5px; }
button:hover:not(:disabled) { background: var(--raised-solid); }
button:disabled { opacity: 0.45; cursor: default; }
.plus { background: var(--raised-solid); color: var(--text); }
.off { margin-left: auto; }
.done, .done:hover:not(:disabled) { background: var(--accent); color: var(--ink); }
@media (max-width: 820px) {
  .ebar { top: 8px; gap: 2px; padding: 5px; }
  button { padding: 0 14px; }
  .word { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
}
@media (max-width: 600px) { .reset { display: none; } button { padding: 0 12px; } }
</style>
