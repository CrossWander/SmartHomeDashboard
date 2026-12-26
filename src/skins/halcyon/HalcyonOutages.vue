<script setup lang="ts">
// «Останні відключення»: when and how long at the left, the charge and what the battery gave at the right, under them
// where it went.
import { computed } from 'vue'
import { historyRange } from '../../components/HistoryView.vue'
import { outageParts, useOutages } from '../../components/OutagesCard.vue'
import { tr } from '../../i18n/tr'

const { last, now } = useOutages()
const rows = computed(() => last.value.map((o) => ({ key: o.start, ...outageParts(o, now.value) })))
</script>

<template>
  <section class="card" aria-labelledby="outages-h">
    <div class="head"><h2 id="outages-h">{{ tr`Останні відключення` }}</h2><a href="#history" @click="historyRange = 'week'">{{ tr`Уся історія` }}</a></div>
    <ul v-if="rows.length">
      <li v-for="r in rows" :key="r.key" :class="{ going: r.going }">
        <i aria-hidden="true"></i>
        <div><b>{{ r.when }}</b><span>{{ r.long }}</span></div>
        <div class="took"><b>{{ r.soc }}</b><span>{{ r.kwh }}</span></div>
        <span class="split">{{ r.split }}</span>
      </li>
    </ul>
    <p v-else>{{ tr`Відключень за тиждень не було (або сайт тоді був закритий).` }}</p>
  </section>
</template>

<style scoped>
.card { display: flex; flex-direction: column; gap: 6px; padding: 20px; }
.head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0 10px; }
h2 { font-size: 17px; font-weight: 620; }
/* 44 px to touch, a line of text to look at. */
a { display: inline-flex; align-items: center; min-height: 44px; margin: -12px 0; font-size: 13px; font-weight: 600; text-decoration: none; }
ul { margin: 0; padding: 0; list-style: none; }
li { display: grid; grid-template-columns: 9px minmax(0, 1fr) auto; gap: 2px 12px; align-items: center; padding: 11px 0; }
li + li { border-top: 1px solid var(--line); }
li:last-child { padding-bottom: 0; }
i { width: 9px; height: 9px; border-radius: 50%; background: var(--line-3); }
.going i { background: var(--warn-fill); box-shadow: 0 0 0 4px color-mix(in srgb, var(--warn-fill) 18%, transparent); }
b { display: block; font-size: 14px; font-weight: 600; }
span { font-size: 12px; color: var(--muted); }
.took { text-align: right; white-space: nowrap; }
.split { grid-column: 2 / -1; text-align: right; text-wrap: balance; }
p { margin: 0; font-size: 14px; line-height: 1.45; color: var(--text-2); }
</style>
