<script setup lang="ts">
// A screen's blocks on a grid. While every block takes a whole row it lays out as the page did before blocks. When some
// stand side by side, the rows are a few pixels each and every block spans as many as it is tall: a narrow one sits next
// to a tall wide one with no hole under it. A list with places stands on twelve columns as place.ts says, each block in a
// box of whole rows that its card fills. In edit mode it draws the draft, a bar over every block and the catalog.
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { stationLabels, useStationInputs } from '../devices/core/overview'
import { useStations } from '../devices/core/stations'
import { activeSkin, blockView, placedOn } from '../skins/skins'
import AddBlock from './AddBlock.vue'
import BlockBar from './BlockBar.vue'
import { dropIndex, dropPlace, type Box } from './drag'
import { draft, editing, resetEditing, stopEditing } from './editing'
import { add, columnsFor, move, nearest, placed, remove, setOption, setStation, setWidth, span, type Columns, type OptionKey, type Screen, type Width } from './layout'
import { ROW as STEP, rowsFor, stack } from './place'
import { BLOCKS } from './registry'
import StationScope from './StationScope.vue'

const props = defineProps<{ screen: Screen; mode: 'simple' | 'detail' }>()
const { list, current } = useStations()
const inputs = useStationInputs()
const on = computed(() => editing.value === props.screen)

const labels = computed(() => stationLabels(inputs.value.map((x) => x.input)))
const nameOf = (st: unknown) => labels.value[inputs.value.findIndex((x) => x.st === st)]
// The stations a block on Огляд may be set to: those that have joined (they have an id).
const stationOptions = computed(() => list.value.flatMap((s) => (s.id.value ? [{ id: s.id.value, name: nameOf(s) }] : [])))

// The new visitor: a card of the station there is not yet has nothing to say on Огляд.
const nobody = computed(() => props.screen === 'home' && inputs.value.every((x) => x.input.blank))

const shown = computed(() => (on.value ? draft.value : placedOn(props.screen)))
const items = computed(() => {
  const many = inputs.value.length > 1
  return shown.value.map((p, i) => {
    const def = BLOCKS[p.block]
    const view = blockView(activeSkin.value, p.block, p)!
    // Only on Огляд a block may name a station; the station page shows its own.
    const own = props.screen === 'home' && def.station
    const st = !def.station ? null : own && p.station ? (list.value.find((s) => s.id.value === p.station) ?? null) : current.value
    const name = st ? nameOf(st) : undefined
    return {
      key: `${i}:${p.block}:${p.station ?? ''}`,
      p,
      def,
      view,
      width: nearest(view.widths, p.width),
      folded: def.folded?.(view.choice) ?? false,
      st,
      name,
      own,
      gone: def.station && !st,
      label: own && many ? name : undefined,
      cardProps: { ...def.props?.({ mode: props.mode, stations: inputs.value.map((x) => x.st) }), ...view.choice },
    }
  })
})

const ROW = 4 // px: a block ends at most this much lower than its content
const grid = ref<HTMLElement>()
const cols = ref<Columns>(12)
const gap = ref(0)
const between = ref(12) // px between columns
const packed = computed(() => items.value.some((it) => span(it.width, cols.value) < cols.value))

// A card made taller than its content is handed the pixels over it: its picture takes them (--grow, a card with
// data-grows on it or in it), or else its bottom padding (--extra). They stick out of the measured box (.inner's margin),
// so what is measured is the content's own height, however tall the card is. A block without one card of its own to
// stretch is handed nothing.
type Own = { px: number; takes: 'grow' | 'extra' | null }
const own = reactive<Record<string, Own>>({})
function ownOf(box: Element, px: number): Own {
  const inner = box.lastElementChild
  const card = inner?.lastElementChild
  const one = card?.classList.contains('card') && inner!.querySelectorAll(':scope > .card').length === 1
  const grows = !!one && (card!.matches('[data-grows]') || !!card!.querySelector('[data-grows]'))
  return { px, takes: grows ? 'grow' : one ? 'extra' : null }
}

const free = computed(() => !on.value && cols.value === 12 && placed(shown.value))
const rects = computed(() =>
  stack(
    shown.value,
    items.value.map((it) => ({ min: Math.min(...it.view.widths), rows: own[it.key]?.px ? rowsFor(own[it.key].px, gap.value) : 0, folded: it.folded })),
  ),
)
/** Pixels to hand the i-th block: up to its box on the free grid, elsewhere up to the height it was pulled to. */
function handed(i: number): number {
  const o = own[items.value[i].key]
  const h = free.value ? rects.value[i].h : cols.value > 1 && !items.value[i].folded ? shown.value[i].h : undefined
  return o?.px && o.takes && h ? Math.max(0, h * STEP - gap.value - o.px) : 0
}
function boxStyle(i: number) {
  const px = handed(i)
  return px ? { [own[items.value[i].key].takes === 'grow' ? '--grow' : '--extra']: `${px}px` } : undefined
}

let ro: ResizeObserver | undefined
const byKey = new Map<string, Element>()
const keyOf = new Map<Element, string>()
function track(key: string, el: Element | null) {
  const was = byKey.get(key)
  if (was === el) return
  if (was) {
    ro?.unobserve(was)
    keyOf.delete(was)
    byKey.delete(key)
  }
  if (el) {
    byKey.set(key, el)
    keyOf.set(el, key)
    ro?.observe(el)
  }
}
onMounted(() => {
  ro = new ResizeObserver((entries) => {
    for (const e of entries) {
      if (e.target === grid.value) {
        cols.value = columnsFor(e.contentRect.width)
        // The page's gap between sections (--blocks-gap), kept between blocks when the rows are small.
        const css = getComputedStyle(grid.value)
        gap.value = parseFloat(css.getPropertyValue('--blocks-gap') || '24') || 0
        between.value = parseFloat(css.columnGap) || 0
      } else {
        const k = keyOf.get(e.target)
        if (k !== undefined) own[k] = ownOf(e.target, e.contentRect.height)
      }
    }
  })
  ro.observe(grid.value!)
  for (const el of byKey.values()) ro.observe(el)
})
onBeforeUnmount(() => {
  ro?.disconnect()
  stopDrag?.()
})

function cellStyle(it: (typeof items.value)[number], i: number) {
  if (free.value) {
    const r = rects.value[i]
    const part = (n: number) => `(100% + ${between.value}px) * ${n / 12}`
    // Not measured yet, a block's place is not known: it is not seen till then.
    const visibility = own[it.key] ? undefined : 'hidden'
    return { left: `calc(${part(r.x)})`, width: `calc(${part(r.w)} - ${between.value}px)`, top: `${r.y * STEP}px`, height: `${Math.max(0, r.h * STEP - gap.value)}px`, visibility } as const
  }
  const s: Record<string, string> = { gridColumn: `span ${span(it.width, cols.value)}` }
  if (packed.value && own[it.key]) {
    s.gridRowEnd = `span ${Math.max(1, Math.ceil((own[it.key].px + handed(i) + gap.value) / ROW))}`
    s.paddingBottom = `${gap.value}px`
  } else if (handed(i)) s.paddingBottom = `${handed(i)}px`
  return s
}
const gridStyle = computed(() => ({
  '--cols': cols.value,
  height: free.value ? `${Math.max(0, Math.max(0, ...rects.value.map((r) => r.y + r.h)) * STEP - gap.value)}px` : undefined,
  marginBottom: packed.value && !free.value ? `${-gap.value}px` : undefined,
}))

// What changed, for a screen reader: the bars' buttons say what they do, this says where the block went.
const said = ref('')
const titleOf = (i: number) => BLOCKS[draft.value[i].block].title
async function focusIn(i: number, pick: string) {
  await nextTick()
  const cell = grid.value?.querySelectorAll(':scope > .cell')[i]
  ;(cell?.querySelector<HTMLElement>(`${pick}:not(:disabled)`) ?? cell?.querySelector<HTMLElement>('button:not(:disabled)'))?.focus()
}
function moveBy(i: number, by: -1 | 1) {
  const j = i + by
  draft.value = move(draft.value, i, j)
  said.value = `Блок «${titleOf(j)}» — ${j + 1} з ${draft.value.length}`
  void focusIn(j, `[data-dir="${by}"]`)
}
function pick(i: number, key: OptionKey, id: string) {
  draft.value = setOption(draft.value, i, key, id)
  const def = BLOCKS[draft.value[i].block]
  def.picked?.()
  const o = def.options!.find((x) => x.key === key)!
  said.value = `${o.title}: ${o.values.find((v) => v.id === id)!.title.toLowerCase()}`
}
function dropAt(i: number) {
  said.value = `«${titleOf(i)}» прибрано`
  draft.value = remove(draft.value, i)
  void focusIn(Math.min(i, draft.value.length - 1), 'button')
}
function addBlock(id: string) {
  draft.value = add(draft.value, { block: id, width: Math.max(...blockView(activeSkin.value, id)!.widths) as Width })
  said.value = `Додано «${BLOCKS[id].title}» — ${draft.value.length} з ${draft.value.length}`
  void focusIn(draft.value.length - 1, 'button')
}
// Dragging by a bar's handle. The pointer is followed frame by frame: near the window's edge the page scrolls, and the
// line shows where the block will land. Escape, a lost pointer or leaving edit mode puts nothing anywhere.
const EDGE = 48 // px from the top or bottom of the window where the page starts to scroll
const lifted = ref<number | null>(null)
const line = ref<Record<string, string> | null>(null)
let stopDrag: (() => void) | undefined
watch(on, (v) => v || stopDrag?.())
const boxes = (): Box[] => items.value.map((it) => byKey.get(it.key)!.getBoundingClientRect())
function lineAt(bs: Box[], x: number, y: number, from: number) {
  if (dropIndex(bs, x, y, from) === from) return null
  const { i, after, beside } = dropPlace(bs, x, y)
  const b = bs[i]
  // Halfway across the gap: 12 px beside a block, the page's gap above and below it.
  return beside
    ? { left: `${(after ? b.left + b.width + 6 : b.left - 6) - 2}px`, top: `${b.top}px`, width: '4px', height: `${b.height}px` }
    : { left: `${b.left}px`, top: `${(after ? b.top + b.height + gap.value / 2 : b.top - gap.value / 2) - 2}px`, width: `${b.width}px`, height: '4px' }
}
function grab(from: number, e: PointerEvent) {
  if (e.button !== 0 || stopDrag) return
  e.preventDefault()
  const el = e.target as HTMLElement
  el.setPointerCapture(e.pointerId)
  let [x, y] = [e.clientX, e.clientY]
  let frame = 0
  const onMove = (ev: PointerEvent) => ([x, y] = [ev.clientX, ev.clientY])
  const onKey = (ev: KeyboardEvent) => ev.key === 'Escape' && end(false)
  const tick = () => {
    const by = y < EDGE ? y - EDGE : y > innerHeight - EDGE ? y - innerHeight + EDGE : 0
    if (by) scrollBy(0, Math.round(by / 3))
    line.value = lineAt(boxes(), x, y, from)
    frame = requestAnimationFrame(tick)
  }
  function end(drop: boolean) {
    cancelAnimationFrame(frame)
    el.removeEventListener('pointermove', onMove)
    el.removeEventListener('pointerup', onUp)
    el.removeEventListener('lostpointercapture', onLost)
    removeEventListener('keydown', onKey)
    stopDrag = undefined
    lifted.value = null
    line.value = null
    const to = drop && on.value ? dropIndex(boxes(), x, y, from) : from
    if (to === from) return
    draft.value = move(draft.value, from, to)
    said.value = `Блок «${titleOf(to)}» — ${to + 1} з ${draft.value.length}`
  }
  const onUp = () => end(true)
  const onLost = () => end(false)
  el.addEventListener('pointermove', onMove)
  el.addEventListener('pointerup', onUp)
  el.addEventListener('lostpointercapture', onLost)
  addEventListener('keydown', onKey)
  stopDrag = () => end(false)
  lifted.value = from
  tick()
}
function reset() {
  if (confirm('Повернути розкладку як була?')) resetEditing()
}
</script>

<template>
  <div class="root">
    <div v-if="on" class="tools" role="toolbar" aria-label="Розкладка">
      <button type="button" @click="stopEditing(true)">Готово</button>
      <button type="button" class="ghost" @click="stopEditing(false)">Скасувати</button>
      <button type="button" class="ghost" @click="reset">Повернути як було</button>
      <p class="sr-only" aria-live="polite">{{ said }}</p>
    </div>
    <div ref="grid" class="blocks" :class="{ packed: packed && !free, free, editing: on }" :style="gridStyle">
      <div v-for="(it, i) in items" :key="it.key" class="cell" :class="{ lifted: lifted === i }" :style="cellStyle(it, i)">
        <div :ref="(el) => track(it.key, el as Element | null)" class="box" :class="{ filled: free || (cols > 1 && it.p.h) }" :style="boxStyle(i)">
          <template v-if="on">
            <BlockBar
              :title="it.def.title"
              :index="i"
              :count="items.length"
              :widths="it.view.widths"
              :width="it.width"
              :options="it.def.options?.map((o) => ({ ...o, value: it.view.choice[o.key]! }))"
              :stations="it.own && stationOptions.length ? stationOptions : undefined"
              :station="it.p.station"
              @move="(by) => moveBy(i, by)"
              @width="(w) => (draft = setWidth(draft, i, w))"
              @option="(key, id) => pick(i, key, id)"
              @station="(id) => (draft = setStation(draft, i, id))"
              @remove="dropAt(i)"
              @grab="(e) => grab(i, e)"
            />
            <p v-if="it.gone" class="ph">Станцію «{{ it.p.station }}» прибрано</p>
            <p v-else class="ph empty-ph">{{ it.def.title }} — зараз порожньо</p>
          </template>
          <!-- No whitespace text in .inner: an empty one must match :empty. Vue drops whitespace that holds a line break. -->
          <div class="inner" :inert="on || undefined">
            <template v-if="it.def.station">
              <StationScope v-if="it.st && !nobody" :station="it.st">
                <p v-if="it.label" class="who">{{ it.label }}</p>
                <section v-if="it.def.needsReading && !it.st.status.value" class="card nodata">
                  <p>{{ it.name }}: немає даних</p>
                </section>
                <component :is="it.view.component" v-else v-bind="it.cardProps" />
              </StationScope>
            </template>
            <component :is="it.view.component" v-else v-bind="it.cardProps" />
          </div>
        </div>
      </div>
    </div>
    <div v-if="line" class="drop-line" :style="line" aria-hidden="true" />
    <AddBlock v-if="on" :on="items.map((it) => it.p.block)" @add="addBlock" />
  </div>
</template>

<style scoped>
.root { display: flex; flex-direction: column; gap: var(--blocks-gap, 24px); }
/* The page sets the gap between its sections: --blocks-gap (Огляд's 24 px by default). */
.blocks { display: grid; grid-template-columns: repeat(var(--cols), minmax(0, 1fr)); gap: var(--blocks-gap, 24px) 12px; }
.blocks.packed { grid-auto-rows: 4px; grid-auto-flow: dense; row-gap: 0; }
/* --hero-h: a height a card asks for of itself is none here, the user sets it. */
.blocks.free { display: block; position: relative; --hero-h: 0px; }
.free > .cell { position: absolute; }
/* A card in a box of whole rows fills it to the edge: the rest of the height goes under its content. */
.filled > .inner:has(> .card) { margin-bottom: calc(var(--extra, 0px) * -1); }
.filled > .inner:has([data-grows]) { margin-bottom: calc(var(--grow, 0px) * -1); } /* only what this card takes: it may have just come in place of one of the other kind */
.filled { --beside: max(330px, 45cqi); } /* what stands beside a picture that grows keeps this width: the same height however tall the picture */
.filled > .inner > :deep(.card:not([data-grows], :has([data-grows]))) { padding-bottom: calc(18px + var(--extra, 0px)) !important; }
.cell { min-width: 0; }
/* A block with nothing to say takes no place and no gap; in edit mode it stays, to be moved or taken away. */
.blocks:not(.editing) > .cell:has(> .box > .inner:empty),
.blocks:not(.editing) > .cell:has(> .box > .inner > .who:only-child) { display: none; }
.box, .inner { display: flow-root; }
.editing .box { padding: 6px; border-radius: 20px; outline: 1px dashed var(--line-2); }
.ph { margin: 0; padding: 18px; border-radius: 16px; background: var(--surface); color: var(--muted); }
.empty-ph { display: none; }
.box:has(> .inner:empty) > .empty-ph { display: block; }
.who { margin: 0 0 6px; font-size: 13px; font-weight: 600; color: var(--muted); }
.nodata p { margin: 0; color: var(--text-2); }
.lifted { opacity: 0.45; }
.drop-line { position: fixed; z-index: 6; border-radius: 2px; background: var(--info); pointer-events: none; }
.tools { position: sticky; top: 8px; z-index: 5; display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 8px; border-radius: 14px; background: var(--surface-solid); border: 1px solid var(--line-2); box-shadow: 0 6px 20px rgb(0 0 0 / 0.25); }
</style>
