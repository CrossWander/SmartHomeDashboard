<script setup lang="ts">
// A screen's blocks on a grid. While every block takes a whole row it lays out as the page did before blocks. When some
// stand side by side, the rows are a few pixels each and every block spans as many as it is tall: a narrow one sits next
// to a tall wide one with no hole under it. A list with places stands on twelve columns as place.ts says, each block in a
// box of whole rows that its card fills. In edit mode it draws the draft, every block in a box of its own at any width:
// carried by the pointer, changed through its menu or by the keyboard.
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue'
import { stationLabels, useStationInputs } from '../devices/core/overview'
import { useStations } from '../devices/core/stations'
import { activeSkin, blockView, placedOn, presets } from '../skins/skins'

import BlockBody from './BlockBody.vue'
import BlockMenu, { type SizeChoice } from './BlockMenu.vue'
import Gallery from './Gallery.vue'
import { dropIndex } from './drag'
import { adding, canReset, change, draft, editing, nextKey, rebase, resetEditing, said, say, startEditing, type Draft } from './editing'
import { follow, longPress } from './gesture'
import { add, columnsFor, drawnWidth, move, placed, remove, setOption, setStation, span, type Columns, type OptionKey, type Placed, type Screen, type Width } from './layout'
import { freeze, MOST, moveTo, narrow, pack, putNew, ROW as STEP, rowsFor, sizeTo, stack, stepTo, trim, type Need, type Rect } from './place'
import { BLOCKS } from './registry'
import { plural, tr } from '../i18n/tr'

const props = defineProps<{ screen: Screen; mode: 'simple' | 'detail' }>()
const { list } = useStations()
const inputs = useStationInputs()
const on = computed(() => editing.value === props.screen)

// The stations a block on Огляд may be set to: those that have joined (they have an id).
const stations = computed(() => {
  const labels = stationLabels(inputs.value.map((x) => x.input))
  return inputs.value.flatMap(({ st }, i) => (st.id.value && list.value.includes(st) ? [{ id: st.id.value, name: labels[i] }] : []))
})

const shown = computed<Placed[]>(() => (on.value ? draft.value : placedOn(props.screen)))
const items = computed(() =>
  shown.value.map((p, i) => {
    const def = BLOCKS[p.block]
    const view = blockView(activeSkin.value, p.block, p)!
    const k = (p as Draft).k ?? i
    const ofStation = props.screen === 'home' && def.station && p.station ? stations.value.find((s) => s.id === p.station) : undefined
    return {
      i,
      k,
      key: `${k}:${p.block}:${p.station ?? ''}`,
      p,
      def,
      view,
      title: ofStation ? `${def.title}, ${ofStation.name}` : def.title,
      width: drawnWidth(view.widths, p.width),
      folded: def.folded?.(view.choice) ?? false,
      gone: props.screen === 'home' && def.station && !!p.station && !ofStation,
    }
  }),
)
type Item = (typeof items.value)[number]
const indexOf = (k: number) => draft.value.findIndex((p) => p.k === k)

const ROW = 4 // px: a block ends at most this much lower than its content
const grid = ref<HTMLElement>()
const cols = ref<Columns>(12)
const wide = ref(0) // px, the grid; 0 — not measured yet
const gap = ref(0)
const between = ref(12) // px between columns
const packed = computed(() => items.value.some((it) => span(it.width, cols.value) < cols.value))
const cw = computed(() => (wide.value + between.value) / cols.value) // px from one column to the next

// A card made taller than its content is handed the pixels over it: its picture takes them (--grow, a card with
// data-grows on it or in it), or else its bottom padding (--extra). They stick out of the measured box (.inner's margin),
// so what is measured is the content's own height, however tall the card is. A block without one card of its own to
// stretch is handed nothing. empty: nothing to say; in edit mode it has the height of the words in its place.
type Own = { px: number; takes: 'grow' | 'extra' | null; empty: boolean }
const own = reactive<Record<string, Own>>({})
function ownOf(box: Element, px: number): Own {
  const inner = box.lastElementChild!
  const card = inner.lastElementChild
  const one = card?.classList.contains('card') && inner.querySelectorAll(':scope > .card').length === 1
  const grows = !!one && (card!.matches('[data-grows]') || !!card!.querySelector('[data-grows]'))
  return { px, takes: grows ? 'grow' : one ? 'extra' : null, empty: !inner.querySelector(':scope > :not(.who)') }
}

/** On twelve columns by places. Else, while edited, each in the first place free, as the page itself lays them out. */
const free = computed(() => cols.value === 12 && placed(shown.value))
const boxed = computed(() => free.value || on.value)
const needs = computed<Need[]>(() =>
  items.value.map((it) => ({ min: Math.min(...it.view.widths), rows: own[it.key]?.px ? rowsFor(own[it.key].px, gap.value) : 0, folded: it.folded })),
)
/** Where the blocks stand when the list is this one: in the order of `items`. */
function standing(list: Placed[]): Rect[] {
  const from = list === shown.value ? list.map((_, i) => i) : list.map((p) => indexOf((p as Draft).k))
  const low = (i: number) => (own[items.value[i].key]?.px ? rowsFor(own[items.value[i].key].px + handed(i), gap.value, ROW) : 0)
  const at = free.value
    ? stack(list, from.map((i) => needs.value[i]))
    : pack(list.map((p, j) => span(drawnWidth(items.value[from[j]].view.widths, p.width), cols.value)), from.map(low), cols.value)
  const out: Rect[] = []
  from.forEach((i, j) => (out[i] = at[j]))
  return out
}
const still = computed(() => (boxed.value ? standing(shown.value) : []))
const rects = computed(() => (lift.value || pull.value ? standing(after.value) : still.value))
/** Pixels to hand the i-th block: up to its box where it has a place, elsewhere up to the height it was pulled to. */
function handed(i: number): number {
  const o = own[items.value[i].key]
  const h = free.value ? rects.value[i].h : cols.value > 1 && !items.value[i].folded ? (pull.value ? after.value : shown.value)[i].h : undefined
  return o?.px && o.takes && h ? Math.max(0, h * STEP - gap.value - o.px) : 0
}
function innerStyle(i: number) {
  const px = handed(i)
  return px ? { [own[items.value[i].key].takes === 'grow' ? '--grow' : '--extra']: `${px}px` } : undefined
}

let ro: ResizeObserver | undefined
let noPress: (() => void) | undefined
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
        wide.value = e.contentRect.width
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
  // On a touch screen a block held for half a second starts the edit mode, as on a phone's home screen.
  noPress = longPress(grid.value!, 500, () => editing.value || startEditing(props.screen))
})
onBeforeUnmount(() => {
  ro?.disconnect()
  noPress?.()
  stop?.()
  clearTimeout(landed)
  clearTimeout(settled)
})

const row = computed(() => (free.value ? STEP : ROW))
const bottom = computed(() => `${Math.max(0, Math.max(0, ...rects.value.map((r) => r.y + r.h)) * row.value - gap.value)}px`)
function boxAt(r: Rect) {
  const part = (n: number) => `(100% + ${between.value}px) * ${n / cols.value}`
  return { left: `calc(${part(r.x)})`, width: `calc(${part(r.w)} - ${between.value}px)`, top: `${r.y * row.value}px`, height: `${Math.max(0, r.h * row.value - gap.value)}px` }
}
function cellStyle(it: Item): Record<string, string | undefined> {
  const l = lift.value
  if (l?.i === it.i) return { ...boxAt(l.from), translate: `${l.dx}px ${l.dy}px` }
  // Not measured yet, a block's place is not known: it is not seen till then. One just added has the focus already, and
  // what is hidden cannot have it.
  if (boxed.value) return { ...boxAt(rects.value[it.i]), ...(own[it.key] ? {} : on.value ? { opacity: '0' } : { visibility: 'hidden' }) }
  const s: Record<string, string> = { gridColumn: `span ${span(it.width, cols.value)}` }
  if (packed.value && own[it.key]) {
    s.gridRowEnd = `span ${Math.max(1, Math.ceil((own[it.key].px + handed(it.i) + gap.value) / ROW))}`
    s.paddingBottom = `${gap.value}px`
  } else if (handed(it.i)) s.paddingBottom = `${handed(it.i)}px`
  return s
}
const gridStyle = computed(() => ({
  '--cols': cols.value,
  ...(boxed.value ? { height: bottom.value } : packed.value && { marginBottom: `${-gap.value}px` }),
  ...(on.value && { '--cw': `${cw.value}px`, '--gap': `${gap.value}px`, '--between': `${between.value}px` }),
}))

/** The blocks laid out anew have been measured. */
const measured = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
// A list without places gets them as it is drawn, before it is seen: from then on a block moves cell by cell.
watch(
  () => wide.value > 0 && on.value && cols.value === 12 && draft.value.length > 0 && !placed(draft.value),
  async (bare) => {
    if (!bare) return
    for (const [k, el] of byKey) own[k] = ownOf(el, parseFloat(getComputedStyle(el).height) || 0)
    const drawn = new Map(items.value.map((it, i) => [it.key, own[it.key].px + handed(i)]))
    const rows = (step: number) => items.value.map((it) => (own[it.key].empty ? 0 : rowsFor(drawn.get(it.key)!, gap.value, step)))
    rebase(freeze(draft.value, pack(items.value.map((it) => it.width), rows(ROW), 12), rows(STEP).map((r, i) => (items.value[i].folded ? 0 : r))))
    await measured()
    if (!on.value || !free.value) return
    // A height that is only the content's own is not kept: nobody set it. A card in a box of rows is itself up to 6 px less.
    const asDrawn = (it: Item) => (drawn.get(it.key) ?? 0) - (own[it.key]?.px ?? 0) < 8
    rebase(trim(draft.value, needs.value.map((n, i) => (asDrawn(items.value[i]) ? { ...n, rows: MOST } : n))))
  },
  { flush: 'post' },
)

// While blocks fly to their places they stay where they are in the document: a node put elsewhere loses its transition and
// its focus. Once they have landed they line up as the list goes, for Tab and a screen reader.
const lined = shallowRef<number[]>([])
const cells = computed(() => {
  const at = (it: Item) => lined.value.indexOf(it.k) + 1 || Infinity
  return on.value ? [...items.value].sort((a, b) => at(a) - at(b) || a.i - b.i) : items.value
})
let landed: ReturnType<typeof setTimeout> | undefined
async function lineUp() {
  const had = document.activeElement as HTMLElement | null
  lined.value = draft.value.map((p) => p.k)
  await nextTick()
  if (had !== document.activeElement && grid.value?.contains(had)) had!.focus({ preventScroll: true })
}

/** Takes the list the draft becomes; false — it is the same. */
function commit(to: Draft[]): boolean {
  if (to === draft.value) return false
  change(to)
  return true
}
const cellOf = (k: number) => byKey.get(items.value.find((it) => it.k === k)?.key ?? '')?.parentElement
function tell(k: number) {
  const i = indexOf(k)
  const { x, y } = rects.value[i]
  const { title } = items.value[i]
  say(free.value ? tr`Блок «${title}»: колонка ${x + 1}, ряд ${y + 1}` : tr`Блок «${title}» — ${i + 1} з ${draft.value.length}`)
}
/** Scrolls to where a block is going to stand, not to where it still is. */
async function reveal(k: number) {
  await nextTick()
  const r = rects.value[indexOf(k)]
  if (!r || !grid.value) return // left meanwhile
  const top = grid.value.getBoundingClientRect().top + r.y * row.value - BAR
  const by = top < 0 ? top : Math.min(top, Math.max(0, top + BAR + r.h * row.value - innerHeight))
  if (by) scrollBy({ top: by, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
}
/** Block i in turn `to`; its empty rows were for the place it leaves. */
function turn(i: number, to: number): Draft[] {
  if (to === i || to < 0 || to >= draft.value.length) return draft.value
  const { top: _, ...p } = draft.value[i]
  return move(draft.value.map((q, j) => (j === i ? p : q)), i, to)
}

// Carrying a block: what is drawn is what the draft would be if it were let go here, so the others make way at once.
type Lift = { i: number; from: Rect; x: number; y: number; dx: number; dy: number }
const lift = shallowRef<Lift | null>(null)
const after = computed(() => {
  if (pull.value) return pulled(pull.value)
  const l = lift.value
  if (!l) return draft.value
  if (free.value) return moveTo(draft.value, needs.value, l.i, l.from.x + Math.round(l.dx / cw.value), l.from.y + Math.round(l.dy / STEP))
  const boxes = still.value.map((r) => ({ left: r.x * cw.value, top: r.y * ROW, width: r.w * cw.value - between.value, height: r.h * ROW - gap.value }))
  return turn(l.i, dropIndex(boxes, l.x + l.dx, l.y + l.dy, l.i))
})

/** Block i made w columns wide (of two columns: 2 — both) and h rows high; h null — its height as it was: set, or by the content. */
function sized(i: number, w: number, h: number | null): Draft[] {
  const n = needs.value[i]
  const { h: had, ...p } = draft.value[i]
  const high = h === null || n.folded ? had : h > n.rows ? Math.min(MOST, h) : undefined
  if (free.value) {
    const r = still.value[i]
    const wide = Math.min(12 - r.x, Math.max(n.min, w))
    if (wide === r.w) return high === had ? draft.value : sizeTo(draft.value, needs.value, i, { h: high ?? 0 })
    return sizeTo(draft.value, needs.value, i, { x: r.x, w: wide, h: high ?? 0 })
  }
  const width = narrow(items.value[i].width, n.min, w > 1)
  const same = width === items.value[i].width // the one saved stays then, also one the card is too wide for
  if (same && high === had) return draft.value
  const to = { ...p, ...(!same && { width, ...(p.x !== undefined && { x: Math.min(p.x, 12 - width) }) }), ...(high && { h: high }) }
  return draft.value.map((q, j) => (j === i ? to : q))
}
/** The height of a block in rows of 40 px, at any number of columns. */
const tall = (i: number) => (needs.value[i].folded ? needs.value[i].rows : Math.max(needs.value[i].rows, draft.value[i].h ?? 0))
function tellSize(k: number) {
  const i = indexOf(k)
  const { width } = items.value[i]
  const h = items.value[i].folded ? 0 : draft.value[i].h
  const across = free.value ? tr`ширина ${rects.value[i].w} із 12` : span(width, cols.value) > 1 ? tr`на обидві колонки` : tr`на одну колонку`
  const high = h ? tr`висота ${h} ${plural(h, 'ряд|ряди|рядів')}` : tr`висота за вмістом`
  say(tr`Блок «${items.value[i].title}»: ${across}, ${high}`)
}

// Pulling a block by its corner. The frame goes with the pointer, the block and those it pushes take the nearest step.
type Pull = { i: number; from: Rect; tall: number; dx: number; dy: number }
const pull = shallowRef<Pull | null>(null)
const settling = shallowRef<number | null>(null) // let go, the frame settles on this block and is gone
let settled: ReturnType<typeof setTimeout> | undefined
function pulled({ i, from, tall, dx, dy }: Pull): Draft[] {
  const down = Math.round(dy / STEP)
  const w = free.value ? from.w + Math.round(dx / cw.value) : from.w * cw.value + dx > 1.5 * cw.value ? 2 : 1
  return sized(i, w, down ? Math.max(1, tall + down) : null)
}
/** Past what a block can be the frame gives a little and no more. */
const soft = (v: number, least: number, most: number) => (v < least ? least - Math.min(14, (least - v) / 6) : v > most ? most + Math.min(14, (v - most) / 6) : v)
const frame = computed(() => {
  const p = pull.value
  if (!p) return settling.value === null || indexOf(settling.value) < 0 ? null : boxAt(rects.value[indexOf(settling.value)])
  const n = needs.value[p.i]
  const wide = (w: number) => w * cw.value - between.value
  const high = (h: number) => h * STEP - gap.value
  const least = free.value ? n.min : n.min > 4 ? cols.value : 1
  const [low, top] = n.folded ? [p.tall, p.tall] : [n.rows, MOST]
  const { left, top: y } = boxAt(p.from)
  // Pulled only sideways the block may take another height by itself: the frame is of that height too.
  const base = Math.round(p.dy / STEP) ? p.tall : tall(p.i)
  return { left, top: y, width: `${soft(wide(p.from.w) + p.dx, wide(least), wide(cols.value - p.from.x))}px`, height: `${soft(high(base) + p.dy, high(low), high(top))}px` }
})
let added = -Infinity // when a block was added: the second press of a double click in the gallery is not one on the page
function press(e: PointerEvent, it: Item) {
  if (e.timeStamp - added < 500 || e.button !== 0 || !e.isPrimary || (e.target as Element).closest('button')) return
  if ((e.target as Element).closest('.arc')) grip(e, it)
  else grab(e, it)
}
function grip(e: PointerEvent, { k }: Item) {
  stop = follow(e, e.target as HTMLElement, {
    start() {
      const i = indexOf(k)
      if (i < 0) return stop?.()
      clearTimeout(settled)
      settling.value = null
      pull.value = { i, from: rects.value[i], tall: tall(i), dx: 0, dy: 0 }
    },
    move: (dx, dy) => pull.value && (pull.value = { ...pull.value, dx, dy }),
    end(done) {
      const to = done ? after.value : draft.value // broken off by «Крок назад», there may be no such block
      pull.value = null
      settling.value = k
      settled = setTimeout(() => (settling.value = null), 320)
      if (commit(to)) tellSize(k)
    },
    tap: () => openMenu(k),
  })
}
let stop: (() => void) | undefined
function grab(e: PointerEvent, { k }: Item) {
  const at = grid.value!.getBoundingClientRect()
  stop = follow(
    e,
    e.currentTarget as HTMLElement,
    {
      start() {
        const i = indexOf(k)
        if (i < 0) return stop?.()
        lift.value = { i, from: rects.value[i], x: e.clientX - at.left, y: e.clientY - at.top, dx: 0, dy: 0 }
      },
      move: (dx, dy) => lift.value && (lift.value = { ...lift.value, dx, dy }),
      end(done) {
        const to = done ? after.value : draft.value
        lift.value = null
        if (commit(to)) tell(k)
      },
      tap: () => openMenu(k),
    },
    { hold: e.pointerType === 'mouse' ? 0 : 200 },
  )
}
/** A finger that carries a block does not scroll the page. */
const onTouch = (e: TouchEvent) => lift.value && e.cancelable && e.preventDefault()

const menu = shallowRef<{ k: number; at: DOMRect } | null>(null)
const picked = computed(() => items.value.find((it) => it.k === menu.value?.k))
function openMenu(k: number) {
  const cell = cellOf(k)
  if (cell) menu.value = { k, at: cell.getBoundingClientRect() }
}
function closeMenu(back: boolean) {
  const k = menu.value?.k
  menu.value = null
  if (back && k !== undefined) cellOf(k)?.focus({ preventScroll: true })
}
const sizes = computed<SizeChoice[]>(() => {
  const it = picked.value
  if (!it || cols.value === 1) return []
  const { w, h } = free.value ? rects.value[it.i] : { w: it.width, h: it.p.h }
  return presets(activeSkin.value, it.p.block, it.p).map((s) => ({
    ...s,
    on: s.w === w && (!s.size || s.size === it.view.choice.size) && (it.folded || h === (free.value ? Math.max(needs.value[it.i].rows, s.h ?? 0) : s.h)),
  }))
})

function step(k: number, dx: number, dy: number) {
  const i = indexOf(k)
  if (!commit(free.value ? stepTo(draft.value, needs.value, i, dx, dy) : turn(i, i + (dx || dy)))) return say(tr`Далі нікуди`)
  tell(k)
  void reveal(k)
}
function toSize(k: number, s: SizeChoice) {
  if (s.on) return
  const i = indexOf(k)
  const was = draft.value[i]
  const to = s.size ? setOption(draft.value, i, 'size', s.size) : draft.value
  if (s.size) BLOCKS[was.block].picked?.()
  if (free.value) {
    // How tall the content is with the choice just made is not known yet: the height asked for is kept as it is.
    const min = Math.min(...blockView(activeSkin.value, was.block, to[i])!.widths)
    const n = needs.value.map((q, j) => (j === i ? { min, rows: s.h ? s.h - 1 : q.rows } : q))
    commit(sizeTo(to, n, i, { x: Math.min(rects.value[i].x, 12 - s.w), w: s.w, h: s.h ?? 0 }))
  } else {
    commit(to.map((p, j) => (j === i ? { ...p, width: s.w, h: s.h, ...(p.x !== undefined && { x: Math.min(p.x, 12 - s.w) }) } : p)))
  }
  say(tr`${s.title} розмір`)
  void reveal(k)
}
function choose(k: number, key: OptionKey, id: string) {
  const i = indexOf(k)
  const def = BLOCKS[draft.value[i].block]
  commit(setOption(draft.value, i, key, id))
  def.picked?.()
  const o = def.options!.find((x) => x.key === key)!
  say(`${o.title}: ${o.values.find((v) => v.id === id)!.title.toLowerCase()}`)
}
async function takeAway(k: number) {
  const i = indexOf(k)
  say(tr`«${items.value[i].title}» прибрано`)
  menu.value = null
  commit(remove(draft.value, i))
  await nextTick()
  const next = draft.value[Math.min(i, draft.value.length - 1)]
  ;(next ? cellOf(next.k) : document.querySelector<HTMLElement>('.ebar .plus'))?.focus({ preventScroll: true })
}
const BAR = 84 // px: the bar of edit mode at the window's top
/** p, whose card is px tall, in the first place free in view. */
async function addBlock(p: Placed, px: number) {
  const k = nextKey()
  added = performance.now()
  if (cols.value === 12) {
    const { widths, choice } = blockView(activeSkin.value, p.block, p)!
    const need = { min: Math.min(...widths), rows: rowsFor(Math.max(80, px), gap.value) /* 80: the words in place of an empty one */, folded: BLOCKS[p.block].folded?.(choice) }
    const { top } = grid.value!.getBoundingClientRect()
    commit(putNew(draft.value, needs.value, { ...p, k }, need, Math.max(0, Math.ceil((BAR - top) / STEP)), (innerHeight - top) / STEP))
  } else commit(add(draft.value, { ...p, k, ...(placed(draft.value) && { x: 0 }) }))
  say(tr`Додано «${BLOCKS[p.block].title}»`)
  await nextTick()
  cellOf(k)?.focus({ preventScroll: true })
  await measured()
  void reveal(k)
}

function stepSize(k: number, dx: number, dy: number) {
  const i = indexOf(k)
  const w = rects.value[i].w + dx
  if (!commit(sized(i, w, dy ? Math.max(1, tall(i) + dy) : null))) return say(tr`Далі нікуди`)
  tellSize(k)
  void reveal(k)
}
const ARROWS: Partial<Record<string, [number, number]>> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
function onKey(e: KeyboardEvent, { k }: Item) {
  if (e.target !== e.currentTarget || e.ctrlKey || e.metaKey || e.altKey || lift.value || pull.value) return
  const by = ARROWS[e.key]
  if (by && e.shiftKey && cols.value > 1) stepSize(k, ...by)
  else if (e.shiftKey) return
  else if (by) step(k, ...by)
  else if (e.key === 'Enter') openMenu(k)
  else if (e.key !== 'Delete' && e.key !== 'Backspace') return
  else if (!e.repeat) void takeAway(k) // held down, it would take the next ones too
  e.preventDefault()
}

/** px: a block so many twelfths wide, on the columns there are. */
const px = (w: Width) => span(w, cols.value) * cw.value - between.value
watch(
  on,
  (v) => {
    stop?.()
    menu.value = null
    lined.value = v ? draft.value.map((p) => p.k) : []
  },
  { immediate: true },
)
watch(cols, () => {
  stop?.()
  menu.value = null
})
// «Крок назад» in the middle of a gesture or with the menu open: the block may be gone, or another one stands in its turn.
watch(
  draft,
  () => {
    stop?.()
    if (menu.value && indexOf(menu.value.k) < 0) menu.value = null
  },
  { flush: 'sync' },
)
watch([draft, lift, pull], () => {
  clearTimeout(landed)
  if (on.value && !lift.value && !pull.value) landed = setTimeout(lineUp, 400)
})
</script>

<template>
  <div class="root">
    <p v-if="on" class="sr-only" aria-live="polite">{{ said }}</p>
    <div ref="grid" class="blocks" :class="{ packed: packed && !boxed, boxed, free, editing: on, carrying: lift || pull }" :style="gridStyle" :onTouchmove="on ? onTouch : undefined">
      <div v-if="lift" class="land" :style="boxAt(rects[lift.i])" />
      <div
        v-for="it in cells"
        :key="it.key"
        class="cell"
        :class="{ lifted: lift?.i === it.i, pulled: pull?.i === it.i, dim: menu && menu.k !== it.k }"
        :style="cellStyle(it)"
        :role="on ? 'group' : undefined"
        :tabindex="on ? 0 : undefined"
        :aria-label="on ? it.title : undefined"
        @pointerdown="on && press($event, it)"
        @keydown="on && onKey($event, it)"
      >
        <div :ref="(el) => track(it.key, el as Element | null)" class="box" :class="{ filled: free || (cols > 1 && it.p.h) }" :style="innerStyle(it.i)">
          <template v-if="on">
            <p v-if="it.gone" class="ph">{{ tr`Станцію «${it.p.station}» прибрано` }}</p>
            <p v-else class="ph empty-ph">{{ tr`${it.title} — зараз порожньо` }}</p>
          </template>
          <!-- No whitespace text in .inner: an empty one must match :empty. Vue drops whitespace that holds a line break. -->
          <div class="inner" :inert="on || undefined">
            <BlockBody :p="it.p" :screen="screen" :mode="mode" />
          </div>
        </div>
        <button v-if="on" type="button" class="minus" :aria-label="tr`Прибрати «${it.title}»`" @click="takeAway(it.k)" />
        <span v-if="on && cols > 1" class="arc"><svg viewBox="0 0 36 36" aria-hidden="true"><path d="M32 6A26 26 0 0 1 6 32" /></svg></span>
      </div>
      <div v-if="frame" class="frame" :class="{ settles: !pull }" :style="frame"><span class="arc"><svg viewBox="0 0 36 36" aria-hidden="true"><path d="M32 6A26 26 0 0 1 6 32" /></svg></span></div>
    </div>
    <template v-if="on">
      <button type="button" class="ghost under" :disabled="!canReset" @click="resetEditing">{{ tr`Повернути як було` }}</button>
      <Gallery v-if="adding" :screen="screen" :mode="mode" :on="items.map((it) => it.p.block)" :wide="px" @add="addBlock" @close="adding = false" />
      <BlockMenu
        v-if="menu && picked"
        :key="menu.k"
        :title="picked.title"
        :sizes="sizes"
        :options="picked.def.options?.map((o) => ({ ...o, value: picked!.view.choice[o.key]! }))"
        :stations="screen === 'home' && picked.def.station && stations.length ? stations : undefined"
        :station="picked.p.station"
        :across="free"
        :at="menu.at"
        @size="(s) => toSize(picked!.k, s)"
        @option="(key, id) => choose(picked!.k, key, id)"
        @station="(id) => commit(setStation(draft, picked!.i, id))"
        @step="(dx, dy) => step(picked!.k, dx, dy)"
        @remove="takeAway(picked!.k)"
        @close="closeMenu"
      />
    </template>
  </div>
</template>

<style scoped src="./grid.css"></style>
