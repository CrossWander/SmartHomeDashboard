<script setup lang="ts">
// One choice in the bar over a block («Показ: стовпчики»): a menu of its values, each with a line on what it is. A native
// popover: Esc and a click outside close it, and the focus goes back to the button. Placed by hand under the button: not
// every browser can anchor it, and at a phone's edge it has to step aside.
import { ref, useId } from 'vue'
import type { BlockOption } from './registry'

const props = defineProps<{ title: string; of: string; values: BlockOption['values']; value: string }>()
const emit = defineEmits<{ pick: [id: string] }>()

const id = useId()
const button = ref<HTMLElement>()
const menu = ref<HTMLElement>()
const chosen = () => props.values.find((v) => v.id === props.value)?.title.toLowerCase() ?? ''
// A browser without popovers (iOS 16, old Firefox): a plain select, without the lines.
const noPopover = typeof HTMLElement !== 'undefined' && !('showPopover' in HTMLElement.prototype)

const EDGE = 8 // px left between the menu and the window
// In the page's coordinates, so it goes with the page. Until it is placed it is not seen.
const at = ref<Record<string, string>>({ visibility: 'hidden' })
function place(e: Event) {
  if ((e as ToggleEvent).newState !== 'open') return void (at.value = { visibility: 'hidden' })
  const b = button.value!.getBoundingClientRect()
  const m = menu.value!.getBoundingClientRect()
  const under = b.bottom + 6
  const over = b.top - 6 - m.height
  const top = under + m.height > innerHeight - EDGE && over > EDGE ? over : under
  const left = Math.max(EDGE, Math.min(b.left, document.documentElement.clientWidth - m.width - EDGE))
  at.value = { left: `${left + scrollX}px`, top: `${top + scrollY}px` }
}
</script>

<template>
  <select v-if="noPopover" :value="value" :aria-label="`${title} «${of}»`" @change="emit('pick', ($event.target as HTMLSelectElement).value)">
    <option v-for="v in values" :key="v.id" :value="v.id">{{ title }}: {{ v.title.toLowerCase() }}</option>
  </select>
  <template v-else>
    <button ref="button" type="button" class="ghost pick" :popovertarget="id" :aria-label="`${title}: ${chosen()}, «${of}»`">{{ title }}: {{ chosen() }}<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 9l7 7 7-7" /></svg></button>
    <div :id="id" ref="menu" popover class="menu" role="group" :aria-label="`${title} «${of}»`" :style="at" @toggle="place">
      <button v-for="v in values" :key="v.id" type="button" :popovertarget="id" popovertargetaction="hide" :aria-pressed="v.id === value" @click="emit('pick', v.id)">
        <b>{{ v.title }}</b><small>{{ v.about }}</small>
      </button>
    </div>
  </template>
</template>

<style scoped>
.pick { display: inline-flex; align-items: center; gap: 6px; min-height: 44px; padding: 0 12px; border-radius: 10px; border: 1px solid var(--line-2); background: var(--bg); color: var(--text); font-size: 14px; font-weight: 400; text-align: left; }
.pick svg { flex: none; }
.pick:has(+ .menu:popover-open) { border-color: var(--accent); }
select { min-height: 44px; max-width: 100%; padding: 0 8px; border-radius: 10px; border: 1px solid var(--line-2); background: var(--bg); color: var(--text); font-size: 14px; }
.menu { position: absolute; inset: auto; margin: 0; width: min(330px, calc(100vw - 16px)); max-height: calc(100dvh - 16px); overflow-y: auto; padding: 6px; border-radius: 14px; background: var(--surface-solid); border: 1px solid var(--line-2); color: var(--text); box-shadow: 0 12px 32px rgb(0 0 0 / 45%); }
.menu:popover-open { display: flex; flex-direction: column; }
.menu button { display: block; min-height: 44px; padding: 9px 12px; border-radius: 9px; background: transparent; color: var(--text); font-weight: 400; text-align: left; }
.menu button:hover { background: var(--raised-solid); }
.menu button[aria-pressed='true'] { background: color-mix(in srgb, var(--accent) 16%, transparent); }
.menu b { display: block; font-size: 14px; font-weight: 600; }
.menu [aria-pressed='true'] b { color: var(--accent-text); }
.menu [aria-pressed='true'] b::before { content: '✓ '; }
.menu small { display: block; margin-top: 2px; font-size: 12px; line-height: 1.35; color: var(--muted); }
</style>
