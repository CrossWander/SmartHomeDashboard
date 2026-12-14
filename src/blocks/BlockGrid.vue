<script setup lang="ts">
// A screen's blocks on a grid. While every block takes a whole row it lays out as the page did before blocks. When some
// stand side by side, the rows are a few pixels each and every block spans as many as it is tall: a narrow one sits next
// to a tall wide one with no hole under it.
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { stationLabels, useStationInputs } from '../devices/core/overview'
import { useStations } from '../devices/core/stations'
import { columnsFor, layoutOf, layouts, span, type Screen } from './layout'
import { BLOCKS, known } from './registry'
import StationScope from './StationScope.vue'

const props = defineProps<{ screen: Screen; mode: 'simple' | 'detail' }>()
const { list, current } = useStations()
const inputs = useStationInputs()

const items = computed(() => {
  const labels = stationLabels(inputs.value.map((x) => x.input))
  const many = inputs.value.length > 1
  return layoutOf(layouts.value, props.screen, known).map((p, i) => {
    const def = BLOCKS[p.block]
    // Only on Огляд a block may name a station; the station page shows its own.
    const st = !def.station ? null : props.screen === 'home' && p.station ? (list.value.find((s) => s.id.value === p.station) ?? null) : current.value
    const name = st ? labels[inputs.value.findIndex((x) => x.st === st)] : undefined
    return {
      key: `${i}:${p.block}:${p.station ?? ''}`,
      p,
      def,
      st,
      name,
      label: props.screen === 'home' && many ? name : undefined,
      cardProps: def.props?.({ mode: props.mode, stations: inputs.value.map((x) => x.st) }) ?? {},
    }
  })
})

const ROW = 4 // px: a block ends at most this much lower than its content
const grid = ref<HTMLElement>()
const cols = ref<1 | 2 | 4>(4)
const gap = ref(0)
const heights = reactive<Record<string, number>>({})
const packed = computed(() => items.value.some((it) => span(it.p.width, cols.value) < cols.value))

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
        gap.value = parseFloat(getComputedStyle(grid.value).getPropertyValue('--blocks-gap') || '24') || 0
      } else {
        const k = keyOf.get(e.target)
        if (k !== undefined) heights[k] = e.contentRect.height
      }
    }
  })
  ro.observe(grid.value!)
  for (const el of byKey.values()) ro.observe(el)
})
onBeforeUnmount(() => ro?.disconnect())

function cellStyle(it: (typeof items.value)[number]) {
  const s: Record<string, string> = { gridColumn: `span ${span(it.p.width, cols.value)}` }
  const h = heights[it.key]
  if (packed.value && h !== undefined) {
    s.gridRowEnd = `span ${Math.max(1, Math.ceil((h + gap.value) / ROW))}`
    s.paddingBottom = `${gap.value}px`
  }
  return s
}
</script>

<template>
  <div ref="grid" class="blocks" :class="{ packed }" :style="{ '--cols': cols, marginBottom: packed ? `${-gap}px` : undefined }">
    <div v-for="it in items" :key="it.key" class="cell" :style="cellStyle(it)">
      <!-- No whitespace text in .inner: an empty one must match :empty. Vue drops whitespace that holds a line break. -->
      <div :ref="(el) => track(it.key, el as Element | null)" class="inner">
        <template v-if="it.def.station">
          <StationScope v-if="it.st" :station="it.st">
            <p v-if="it.label" class="who">{{ it.label }}</p>
            <section v-if="it.def.needsReading && !it.st.status.value" class="card nodata">
              <p>{{ it.name }}: немає даних</p>
            </section>
            <component :is="it.def.component" v-else v-bind="it.cardProps" />
          </StationScope>
        </template>
        <component :is="it.def.component" v-else v-bind="it.cardProps" />
      </div>
    </div>
  </div>
</template>

<style scoped>
/* The page sets the gap between its sections: --blocks-gap (Огляд's 24 px by default). */
.blocks { display: grid; grid-template-columns: repeat(var(--cols), minmax(0, 1fr)); gap: var(--blocks-gap, 24px) 12px; }
.blocks.packed { grid-auto-rows: 4px; grid-auto-flow: dense; row-gap: 0; }
.cell { min-width: 0; }
/* A block with nothing to say takes no place and no gap. */
.cell:has(> .inner:empty), .cell:has(> .inner > .who:only-child) { display: none; }
.inner { display: flow-root; }
.who { margin: 0 0 6px; font-size: 13px; font-weight: 600; color: var(--muted); }
.nodata p { margin: 0; color: var(--text-2); }
</style>
