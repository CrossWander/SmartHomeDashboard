<script setup lang="ts">
// The wall laid out freely: every block a box in percent of the screen, later ones over earlier ones. A wall's own block
// is drawn as on today's wall and scaled to fill its box: its text grows with the box, and a box seeded from the screen
// shows it the size it was. Any other card keeps its size and scrolls inside its box.
// In edit mode a box moves by any part of it and grows by its corner; from the keyboard, arrows and Shift with arrows.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { stationLabels, useStationInputs } from '../devices/core/overview'
import { useStations } from '../devices/core/stations'
import { activeSkin, wallView } from '../skins/skins'
import { BLOCKS } from './registry'
import StationScope from './StationScope.vue'
import { moveBox, type WallPlaced } from './wall'
import { tr } from '../i18n/tr'

const props = defineProps<{ list: WallPlaced[]; editing: boolean }>()
const emit = defineEmits<{ change: [list: WallPlaced[]] }>()

const { list: stations, current } = useStations()
const inputs = useStationInputs()
const labels = computed(() => stationLabels(inputs.value.map((x) => x.input)))
const nameOf = (st: unknown) => labels.value[inputs.value.findIndex((x) => x.st === st)]
// The stations a block may be set to: those that have joined (they have an id).
const stationOptions = computed(() => stations.value.flatMap((s) => (s.id.value ? [{ id: s.id.value, name: nameOf(s) }] : [])))

const items = computed(() => {
  const many = inputs.value.length > 1
  return props.list.flatMap((p, i) => {
    const view = wallView(activeSkin.value, p.block)
    if (!view) return []
    const def = BLOCKS[p.block]
    const st = !def.station ? null : p.station ? (stations.value.find((s) => s.id.value === p.station) ?? null) : current.value
    const name = st ? nameOf(st) : undefined
    return [{
      key: `${i}:${p.block}:${p.station ?? ''}`,
      i,
      p,
      def,
      component: view.component,
      st,
      name,
      own: def.screens?.join() === 'wall',
      gone: def.station && !st,
      label: def.station && many ? name : undefined,
      cardProps: { ...def.props?.({ mode: 'simple', stations: inputs.value.map((x) => x.st) }), ...view.choice },
    }]
  })
})

// A block's bar in edit mode stands over its box, not on what it shows; at the top of the screen under it, and inside a
// box the height of the screen.
const BAR = 46 // px
const barAt = (p: WallPlaced) => ((p.y * tall.value) / 100 >= BAR ? 'above' : ((100 - p.y - p.h) * tall.value) / 100 >= BAR ? 'under' : 'inside')
const put = (i: number, b: WallPlaced) => emit('change', props.list.map((p, j) => (j === i ? b : p)))
function setStation(i: number, id: string) {
  const { station: _, ...rest } = props.list[i]
  put(i, id ? { ...rest, station: id } : rest)
}

// A wall's own block, fitted: laid out at the box's width divided by the scale and scaled, the largest scale at which
// it fits. Within a step (0.5 % of the screen) of its own height the box shows it as it is: the box was seeded from it.
// A block lower than the smallest box (5 %) counts from that box, so it is as it was there and grows smoothly from it;
// a line as wide as its box, which cannot grow, stays as it is. In a box lower than the block asks for, a block with a part
// that can give way (data-low, --low is the box's height: WallSchedule's bars) lets it do so before it is scaled down.
const canvas = ref<HTMLElement>()
const tall = ref(0) // the canvas's height, px: where a block's bar fits
const fits = new Map<Element, HTMLElement>() // a fitted element by itself and by its box
let ro: ResizeObserver | undefined
let frame = 0
function refit(el: HTMLElement) {
  const box = el.parentElement!
  const [W, H] = [box.clientWidth, box.clientHeight]
  if (!W || !H) return
  const lay = (s: number) => {
    el.style.width = `${W / s}px`
    el.style.setProperty('--low', `${H / s}px`)
  }
  const ok = (s: number) => {
    lay(s)
    return el.offsetHeight * s <= H + 0.5 && el.scrollWidth <= W / s + 1
  }
  let s = 1
  const screen = canvas.value?.clientHeight ?? 0
  el.removeAttribute('data-low')
  lay(1)
  el.toggleAttribute('data-low', el.offsetHeight - H > screen * 0.005)
  const own = el.offsetHeight
  if (Math.abs(own - H) > screen * 0.005 || el.scrollWidth > W + 1) {
    let [lo, hi] = [0.2, 6]
    for (let k = 0; k < 14; k++) {
      const m = (lo + hi) / 2
      if (ok(m)) lo = m
      else hi = m
    }
    s = Math.max(Math.min(1, lo), lo * Math.min(1, own / (screen * 0.05)))
  }
  lay(s)
  el.style.transform = s === 1 ? '' : `scale(${s})`
}
const fitted = new Map<string, [HTMLElement, HTMLElement]>() // by block key: the fitted element and its box
function fitTo(key: string, el: Element | null) {
  const was = fitted.get(key)
  if (was?.[0] === el) return
  for (const e of was ?? []) {
    ro?.unobserve(e)
    fits.delete(e)
  }
  fitted.delete(key)
  if (!(el instanceof HTMLElement)) return
  const pair: [HTMLElement, HTMLElement] = [el, el.parentElement!]
  fitted.set(key, pair)
  for (const e of pair) {
    fits.set(e, el)
    ro?.observe(e)
  }
}
onMounted(() => {
  // A frame later, not inside the observer: a refit changes the sizes it watches.
  ro = new ResizeObserver((es) => {
    tall.value = canvas.value!.clientHeight
    const due = new Set(es.flatMap((e) => fits.get(e.target) ?? []))
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(() => due.forEach(refit))
  })
  ro.observe(canvas.value!)
  for (const e of fits.keys()) ro.observe(e)
})

// Moving and sizing by the pointer: captured, so a fast hand does not lose the box; Escape puts it back.
let stopDrag: (() => void) | undefined
function grab(i: number, e: PointerEvent, how: 'move' | 'size') {
  if (e.button !== 0 || stopDrag || (e.target as Element).closest('button, select')) return
  e.preventDefault()
  const el = e.currentTarget as HTMLElement
  el.setPointerCapture(e.pointerId)
  const b0 = props.list[i]
  const [x0, y0] = [e.clientX, e.clientY]
  const r = canvas.value!.getBoundingClientRect()
  const onMove = (ev: PointerEvent) => put(i, moveBox(b0, ((ev.clientX - x0) / r.width) * 100, ((ev.clientY - y0) / r.height) * 100, how))
  const onKey = (ev: KeyboardEvent) => {
    if (ev.key !== 'Escape') return
    put(i, b0)
    end()
  }
  function end() {
    el.removeEventListener('pointermove', onMove)
    el.removeEventListener('pointerup', end)
    el.removeEventListener('lostpointercapture', end)
    removeEventListener('keydown', onKey)
    stopDrag = undefined
  }
  el.addEventListener('pointermove', onMove)
  el.addEventListener('pointerup', end)
  el.addEventListener('lostpointercapture', end)
  addEventListener('keydown', onKey)
  stopDrag = end
}
const ARROW: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
function key(i: number, e: KeyboardEvent) {
  const d = ARROW[e.key]
  if (!d || e.target !== e.currentTarget) return
  e.preventDefault()
  put(i, moveBox(props.list[i], d[0], d[1], e.shiftKey ? 'size' : 'move'))
}
onBeforeUnmount(() => {
  stopDrag?.()
  ro?.disconnect()
  cancelAnimationFrame(frame)
})
</script>

<template>
  <div ref="canvas" class="canvas" :class="{ editing }">
    <div
      v-for="it in items"
      v-show="editing || !it.gone"
      :key="it.key"
      class="slot"
      :class="{ own: it.own }"
      :style="{ left: `${it.p.x}%`, top: `${it.p.y}%`, width: `${it.p.w}%`, height: `${it.p.h}%` }"
      :tabindex="editing ? 0 : undefined"
      :aria-label="editing ? tr`«${it.def.title}»: стрілки — посунути, Shift і стрілки — розмір` : undefined"
      @pointerdown="editing && grab(it.i, $event, 'move')"
      @keydown="editing && key(it.i, $event)"
    >
      <div class="inner" :inert="editing || undefined">
        <div v-if="it.own" :ref="(el) => fitTo(it.key, el as Element | null)" class="fit">
          <component :is="it.component" v-bind="it.cardProps" />
        </div>
        <template v-else-if="it.def.station">
          <StationScope v-if="it.st" :station="it.st">
            <p v-if="it.label" class="who">{{ it.label }}</p>
            <section v-if="it.def.needsReading && !it.st.status.value" class="card nodata">
              <p>{{ tr`${it.name}: немає даних` }}</p>
            </section>
            <component :is="it.component" v-else v-bind="it.cardProps" />
          </StationScope>
        </template>
        <component :is="it.component" v-else v-bind="it.cardProps" />
      </div>
      <template v-if="editing">
        <p v-if="it.gone" class="ph">{{ tr`Станцію «${it.p.station}» прибрано` }}</p>
        <div class="bar" :class="barAt(it.p)">
          <b>{{ it.def.title }}</b>
          <select
            v-if="it.def.station && stationOptions.length"
            :value="it.p.station ?? ''"
            :aria-label="tr`Станція «${it.def.title}»`"
            @change="setStation(it.i, ($event.target as HTMLSelectElement).value)"
          >
            <option value="">{{ tr`Поточна` }}</option>
            <option v-for="s in stationOptions" :key="s.id" :value="s.id">{{ s.name }}</option>
          </select>
          <button type="button" class="ghost icon" :aria-label="tr`Прибрати «${it.def.title}»`" @click="emit('change', list.filter((_, j) => j !== it.i))">✕</button>
        </div>
        <span class="corner" aria-hidden="true" @pointerdown.stop="grab(it.i, $event, 'size')"></span>
      </template>
    </div>
  </div>
</template>

<style scoped>
.canvas { position: absolute; inset: 0; overflow: hidden; }
.slot { position: absolute; }
.inner { position: absolute; inset: 0; overflow: auto; }
/* A wall's own block is scaled, not scrolled; a few pixels over its box (within a step) are left to show. */
.own > .inner { overflow: visible; }
.fit { position: absolute; left: 0; top: 0; transform-origin: 0 0; }
.who { margin: 0 0 6px; font-size: 13px; font-weight: 600; color: var(--muted); }
.nodata p { margin: 0; color: var(--text-2); }
.editing .slot { outline: 2px dashed var(--line-3); outline-offset: -1px; cursor: move; touch-action: none; user-select: none; -webkit-user-select: none; }
.editing .slot:focus-visible { outline: 2px solid var(--info); }
.canvas { isolation: isolate; } /* the bars of the blocks stay under the wall's own bar */
.bar { position: absolute; left: 0; z-index: 1; display: flex; flex-wrap: wrap; align-items: center; gap: 6px; max-width: 100%; padding: 4px 4px 4px 10px; border-radius: 10px; background: var(--raised-solid); border: 1px solid var(--line-2); font-size: 13px; cursor: auto; }
.bar select { min-height: 36px; padding: 0 6px; border-radius: 8px; border: 1px solid var(--line-2); background: var(--bg); color: var(--text); }
.bar.above { bottom: calc(100% + 2px); }
.bar.under { top: calc(100% + 2px); }
.bar.inside { top: 0; }
.icon { min-width: 36px; min-height: 36px; padding: 0; }
.ph { position: absolute; inset: 8px 8px auto; margin: 0; padding: 12px; border-radius: 12px; background: var(--surface); color: var(--muted); }
.corner { position: absolute; right: 0; bottom: 0; z-index: 1; width: 28px; height: 28px; border-radius: 10px 0 0 0; background: var(--info); cursor: nwse-resize; touch-action: none; }
</style>
