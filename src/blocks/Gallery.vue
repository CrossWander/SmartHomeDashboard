<script setup lang="ts">
// «Додати блок»: every block of the grid as its live card, the way it would look on this page, those not on it first.
// A sheet over the page; Esc, ✕ or a press beside it closes it, and the focus goes back to where it was.
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { activeSkin, blockView, presets } from '../skins/skins'
import BlockBody from './BlockBody.vue'
import type { Placed, Screen, Width } from './layout'
import { BLOCKS } from './registry'
import { tr } from '../i18n/tr'

/** on: the blocks of the page; wide: px a block so many twelfths wide takes on it now. */
const props = defineProps<{ screen: Screen; mode: 'simple' | 'detail'; on: string[]; wide: (w: Width) => number }>()
/** px: how tall the card is there. */
const emit = defineEmits<{ add: [p: Placed, px: number]; close: [] }>()

// Each in its smallest ready size: that is how it is added.
const all = computed(() =>
  Object.values(BLOCKS)
    .filter((b) => (b.screens ?? ['grid']).includes('grid'))
    .map((def) => {
      const { w, size } = presets(activeSkin.value, def.id, {})[0] ?? { w: Math.max(...blockView(activeSkin.value, def.id)!.widths) as Width }
      const p: Placed = { block: def.id, width: w, ...(size && { size }) }
      return { def, p, has: props.on.includes(def.id) }
    })
    .sort((a, b) => Number(a.has) - Number(b.has)),
)

const sheet = ref<HTMLDialogElement>()
const shots = new Map<string, HTMLElement>()
// A card is drawn once it comes near the view, so the sheet opens at once: one in a frame.
const near = reactive(new Set<string>())
const queue: string[] = []
let frame = 0
function draw() {
  const id = queue.shift()
  if (id) near.add(id)
  frame = queue.length ? requestAnimationFrame(draw) : 0
}
let io: IntersectionObserver | undefined
// The whole card goes into its window.
let ro: ResizeObserver | undefined
const ROOM = 12 // px left round it
function fit(el: Element) {
  const box = el.closest<HTMLElement>('.show')!
  const shot = box.querySelector<HTMLElement>('.shot')
  if (!shot?.offsetHeight) return
  shot.style.scale = `${Math.min(1, (box.clientWidth - 2 * ROOM) / shot.offsetWidth, (box.clientHeight - 2 * ROOM) / shot.offsetHeight)}`
}
onMounted(() => {
  sheet.value!.showModal()
  ro = new ResizeObserver((entries) => entries.forEach((e) => fit(e.target)))
  io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue
        io!.unobserve(e.target)
        queue.push((e.target as HTMLElement).dataset.id!)
      }
      frame ||= requestAnimationFrame(draw)
    },
    { root: sheet.value, rootMargin: '200px' },
  )
  for (const el of sheet.value!.querySelectorAll('.show')) {
    io.observe(el)
    ro.observe(el)
  }
})
onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  io?.disconnect()
  ro?.disconnect()
})
function track(id: string, el: HTMLElement | null) {
  const was = shots.get(id)
  if (was === el || (!was && !el)) return
  if (was) ro?.unobserve(was)
  if (el) {
    shots.set(id, el)
    ro?.observe(el)
  } else shots.delete(id)
}
async function pick(p: Placed) {
  near.add(p.block) // pressed before its turn to be drawn
  await nextTick()
  const px = shots.get(p.block)!.offsetHeight
  sheet.value!.close()
  emit('add', p, px)
}
</script>

<template>
  <dialog ref="sheet" class="gallery" aria-labelledby="gallery-h" @close="emit('close')" @click.self="sheet!.close()">
    <div class="in">
      <header>
        <h2 id="gallery-h">{{ tr`Додати блок` }}</h2>
        <button type="button" class="x" :aria-label="tr`Закрити`" @click="sheet!.close()">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M5 5l14 14M19 5 5 19" /></svg>
        </button>
      </header>
      <ul>
        <li v-for="{ def, p, has } in all" :key="def.id">
          <div class="show" :data-id="def.id" @click="pick(p)">
            <!-- No whitespace text in .shot: an empty one must match :empty. -->
            <div v-if="near.has(def.id)" :ref="(el) => track(def.id, el as HTMLElement | null)" class="shot" inert :style="{ width: `${wide(p.width)}px` }"><BlockBody :p="p" :screen="screen" :mode="mode" /></div>
            <p class="nothing">{{ tr`зараз порожньо` }}</p>
          </div>
          <div class="cap">
            <div><b>{{ def.title }}</b> <em v-if="has">{{ tr`вже є` }}</em><span>{{ def.about }}</span></div>
            <button type="button" class="plus" :class="{ again: has }" :aria-label="tr`Додати «${def.title}»`" @click="pick(p)">+</button>
          </div>
        </li>
      </ul>
    </div>
  </dialog>
</template>

<style scoped>
/* A card's root has this file's scope too: nothing here may go by a name or a tag a card could have. */
.gallery { width: min(1120px, calc(100vw - 40px)); max-width: none; max-height: 80dvh; margin: auto auto 0; padding: 0; border: 1px solid var(--line-2); border-bottom: 0; border-radius: 30px 30px 0 0; background: var(--surface-solid); color: var(--text); overflow-y: auto; overscroll-behavior: contain; box-shadow: 0 -20px 60px rgb(0 0 0 / 40%); animation: rise 0.36s cubic-bezier(0.22, 1.12, 0.36, 1); }
.gallery::backdrop { background: rgb(5 7 10 / 55%); }
@keyframes rise { from { transform: translateY(60px); opacity: 0; } }
.in { padding: 0 24px calc(28px + env(safe-area-inset-bottom)); }
.in > header { position: sticky; top: 0; z-index: 2; display: flex; align-items: center; justify-content: space-between; gap: 12px; margin: 0 -24px; padding: 16px 24px 12px; background: var(--surface-solid); }
.in > header h2 { font-size: 20px; }
.x { display: grid; place-items: center; width: 44px; padding: 0; border-radius: 50%; background: var(--raised-solid); color: var(--text-2); }
.in > ul { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(240px, 100%), 1fr)); gap: 20px 16px; margin: 0; padding: 0; list-style: none; }
.in > ul > li { content-visibility: auto; contain-intrinsic-size: auto 260px; } /* those out of view are not laid out: the sheet opens sooner */
.show { position: relative; display: grid; place-items: center; height: 190px; border-radius: 20px; background: var(--bg); overflow: hidden; cursor: pointer; }
/* In its real width, made smaller as a picture. --hero-h: as in the grid, no height of its own. */
.shot { position: absolute; left: 50%; top: 50%; translate: -50% -50%; --hero-h: 0px; display: flow-root; }
.nothing { display: none; margin: 0; color: var(--muted); font-size: 14px; }
.shot:empty + .nothing, .shot:has(> .who:only-child) + .nothing { display: block; }
.shot:has(> .who:only-child) { visibility: hidden; }
.cap { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 10px 4px 0; }
.cap div { flex: 1; min-width: 0; }
.cap b { font-size: 14.5px; }
.cap span { display: block; margin-top: 2px; font-size: 13px; line-height: 1.35; color: var(--muted); }
.cap em { margin-left: 4px; padding: 1px 8px; border-radius: 9px; background: var(--raised-solid); font-style: normal; font-size: 12.5px; white-space: nowrap; color: var(--text-2); }
.plus { flex: none; width: 44px; padding: 0; border-radius: 50%; background: var(--accent); color: var(--ink); font-size: 22px; line-height: 1; }
.plus.again { background: var(--raised-solid); color: var(--text); }
@media (max-width: 600px) {
  .gallery { width: 100vw; max-height: 92dvh; }
  .in { padding: 0 16px calc(28px + env(safe-area-inset-bottom)); }
  .in > header { margin: 0 -16px; padding: 12px 16px; }
}
@media (prefers-reduced-motion: reduce) { .gallery { animation: none; } }
</style>
