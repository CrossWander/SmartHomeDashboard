<script setup lang="ts">
// «Тема»: the button of a top bar and the panel it opens — the skin, in Halcyon its palette and colours, light or dark.
// Every change is on the page at once and kept on this device. A native popover, as the account's menu.
import { computed, ref } from 'vue'
import { THEMES, theme } from '../components/theme'
import { PALETTES } from './halcyon/palettes'
import { look, PALETTE_IDS, shown, shownOf, systemLight, withColor, withoutColors, type PaletteId, type Role } from './look'
import { SKINS } from './skins'

defineOptions({ inheritAttrs: false }) // the bar's class is the button's

const noPopover = typeof HTMLElement !== 'undefined' && !('showPopover' in HTMLElement.prototype)
const open = ref(false)
const toggle = () => noPopover && (open.value = !open.value)

const halcyon = computed(() => look.value.skin === 'halcyon')
const own = (p: PaletteId, mode = shown.value) => PALETTES[p].modes[mode] ?? PALETTES[p].modes.dark
// As the page will be with it: from Night, always dark, another palette may be light.
const swatch = (p: PaletteId) => {
  const t = own(p, shownOf({ ...look.value, palette: p }, systemLight.value))
  return { '--p-bg': t.bg, '--p-line': t.line, '--p-a': t.accent, '--p-b': t.green, '--p-c': t.orange, '--p-s': t.surface }
}
const COLORS: { role: Role; label: string; token: 'accent' | 'green' | 'orange' | 'red' | 'cyan' }[] = [
  { role: 'accent', label: 'Акцент', token: 'accent' },
  { role: 'ok', label: 'Світло є', token: 'green' },
  { role: 'warn', label: 'Без світла', token: 'orange' },
  { role: 'err', label: 'Тривога', token: 'red' },
  { role: 'info', label: 'Вхід', token: 'cyan' },
]
const edits = computed(() => look.value.colors[look.value.palette])
const colorOf = (c: (typeof COLORS)[number]) => edits.value?.[c.role] ?? own(look.value.palette)[c.token]
const setColor = (role: Role, e: Event) => (look.value = withColor(look.value, role, (e.target as HTMLInputElement).value))
// The button goes with the edits: the keyboard stays here, on the first of the colours.
function reset(e: Event) {
  ;(e.currentTarget as HTMLElement).closest('section')?.querySelector('input')?.focus()
  look.value = withoutColors(look.value)
}
</script>

<template>
  <button type="button" v-bind="$attrs" class="look-button" aria-label="Тема" title="Тема" popovertarget="look" @click="toggle">
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M12 3a9 9 0 1 0 0 18c1.4 0 2-1 2-2 0-1.3-1-1.6-1-2.8 0-1 .8-1.7 1.8-1.7H17a4 4 0 0 0 4-4C21 6.3 17 3 12 3Z" /><path d="M7.5 12h.01M9.5 7.5h.01M14.5 7.5h.01" stroke-width="2.6" />
    </svg>
  </button>
  <div id="look" popover class="look" :class="{ open }">
    <!-- On a phone the panel lies over its button, and an iPhone before iOS 18.3 closes it by no tap outside. -->
    <div class="top">
      <h2>Тема</h2>
      <button type="button" class="ghost close" aria-label="Закрити" popovertarget="look" popovertargetaction="hide" @click="open = false">✕</button>
    </div>
    <section>
      <h3>Скін</h3>
      <div class="seg" role="group" aria-label="Скін">
        <button v-for="s in SKINS" :key="s.id" type="button" :aria-pressed="look.skin === s.id" @click="look = { ...look, skin: s.id }">{{ s.title }}</button>
      </div>
    </section>
    <section>
      <h3>Світла чи темна</h3>
      <div class="seg" role="group" aria-label="Світла чи темна">
        <button v-for="t in THEMES" :key="t.id" type="button" :aria-pressed="theme === t.id" @click="theme = t.id">{{ t.label }}</button>
      </div>
      <p v-if="halcyon && look.palette === 'night' && theme === 'light'" class="note">У Night немає світлих кольорів — вона лишається темною.</p>
    </section>
    <template v-if="halcyon">
      <section>
        <h3>Кольори</h3>
        <div class="pals" role="group" aria-label="Кольори">
          <button v-for="p in PALETTE_IDS" :key="p" type="button" class="pal" :aria-pressed="look.palette === p" @click="look = { ...look, palette: p }">
            <span class="sw" :style="swatch(p)" aria-hidden="true"><i /><i /><i /></span>
            <span class="nm">{{ PALETTES[p].title }} <small v-if="!PALETTES[p].modes.light">лише темна</small></span>
          </button>
        </div>
      </section>
      <section>
        <h3>Змінити кольори в «{{ PALETTES[look.palette].title }}»</h3>
        <div class="cols">
          <label v-for="c in COLORS" :key="c.role"><input type="color" :value="colorOf(c)" @input="setColor(c.role, $event)" />{{ c.label }}</label>
        </div>
        <p class="note">Текст цим кольором сайт сам робить темнішим чи світлішим, щоб його було добре видно.</p>
        <button v-if="edits" type="button" class="ghost" @click="reset">Повернути кольори теми</button>
      </section>
    </template>
  </div>
</template>

<style scoped>
.look-button { anchor-name: --look; }
/* Under the button where the browser can anchor it, else at the top right of the window; on a phone across it. Narrower
   than 1160 px the classic bar takes two rows, its buttons at the left: the panel stays at the right. */
.look { display: none; position: fixed; inset: 72px 16px auto auto; margin: 0; width: min(372px, calc(100vw - 32px)); max-height: calc(100dvh - 96px); overflow-y: auto; padding: 0 18px 18px; border-radius: 20px; background: var(--surface-solid); border: 1px solid var(--line-2); color: var(--text); box-shadow: 0 16px 40px rgb(0 0 0 / 45%); }
@supports (anchor-name: --a) {
  @media (min-width: 1160px) { .look { position-anchor: --look; inset: calc(anchor(bottom) + 8px) auto auto auto; right: anchor(right); } }
}
/* Two rules: a browser that does not know :popover-open drops the whole rule it is in. */
.look:popover-open { display: flex; flex-direction: column; gap: 18px; }
.look.open { display: flex; flex-direction: column; gap: 18px; z-index: 20; }
.top { position: sticky; top: 0; z-index: 1; display: flex; align-items: center; justify-content: space-between; margin: 0 -18px -8px; padding: 10px 10px 6px 18px; background: var(--surface-solid); }
.close { width: 44px; padding: 0; border-color: transparent; }
section { display: flex; flex-direction: column; align-items: flex-start; gap: 10px; }
h3 { font-size: 13px; font-weight: 600; color: var(--muted); }
.note { margin: 0; }
.seg { background: var(--raised); }
.pals { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 6px; width: 100%; } /* one in a row on a 320 px phone */
.pal { display: flex; align-items: center; gap: 10px; min-height: 48px; padding: 5px 10px 5px 6px; border-radius: 14px; background: transparent; border: 1px solid var(--line-2); color: var(--text); font-size: 14px; text-align: left; }
.pal[aria-pressed='true'] { border-color: var(--accent-text); box-shadow: inset 0 0 0 1px var(--accent-text); }
.sw { display: flex; align-items: center; justify-content: center; gap: 3px; flex: none; width: 46px; height: 34px; border-radius: 10px; border: 1px solid var(--line-2); background: linear-gradient(var(--p-s), var(--p-s)), var(--p-bg); }
.sw i { width: 9px; height: 9px; border-radius: 50%; background: var(--p-a); }
.sw i:nth-child(2) { background: var(--p-b); }
.sw i:nth-child(3) { background: var(--p-c); }
.nm { line-height: 1.2; }
.nm small { display: block; font-size: 12px; font-weight: 400; color: var(--muted); }
.cols { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 4px 12px; width: 100%; }
.cols label { display: flex; align-items: center; gap: 10px; min-height: 44px; font-size: 14px; cursor: pointer; }
input[type='color'] { flex: none; width: 44px; height: 34px; padding: 2px; border-radius: 10px; border: 1px solid var(--line-2); background: var(--raised); cursor: pointer; }
</style>
