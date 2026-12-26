<script setup lang="ts">
// Today as the stations saw it, on the same 24 hours as the picture above. The words are the frame's («Фактично…»).
import type { FactSegment } from '../../devices/core/actual'
import { dayPos } from '../scheduleCompact'
import { tr } from '../../i18n/tr'

/** bare: the show has a name for it of its own. */
const props = defineProps<{ segments: FactSegment[]; start: number; bare?: boolean }>()
const pos = (t: number) => dayPos(t, props.start)
</script>

<template>
  <div class="fact" :class="{ bare }" aria-hidden="true">
    <span v-if="!bare">{{ tr`факт` }}</span>
    <i v-for="g in segments" :key="g.from" :class="`k-${g.kind}`" :style="{ left: `${pos(g.from)}%`, width: `${pos(g.to) - pos(g.from)}%` }" />
  </div>
</template>

<style scoped>
.fact { position: relative; height: calc(8px + var(--share, 0px)); margin-top: 18px; }
i { position: absolute; top: 0; bottom: 0; }
i:first-of-type { border-radius: 4px 0 0 4px; }
i:last-of-type { border-radius: 0 4px 4px 0; }
.fact.bare { margin: 0; }
.k-off { background: var(--fact-off, #E8743B); }
.k-on { background: var(--ok-dim); }
.k-unseen { background: repeating-linear-gradient(135deg, #6B717C 0 3px, var(--surface) 3px 7px); }
/* Over the strip in a narrow card; beside it where the scale's numbers leave room. */
span { position: absolute; left: 0; bottom: calc(100% + 1px); font-size: 11px; line-height: 14px; color: var(--muted); }
@container (min-width: 420px) {
  .fact:not(.bare) { margin-top: 6px; }
  span { left: auto; right: calc(100% + 6px); bottom: -3px; }
}
</style>
