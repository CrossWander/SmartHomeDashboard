<script setup lang="ts">
// The charge and how long it lasts: one station big, several in columns. Of every station, not of one.
import { useWall } from './useWall'
import { tr } from '../../i18n/tr'

const { many, columns, live, big, soc } = useWall()
</script>

<template>
  <div v-if="many" class="cols" data-block="wallCharge">
    <div v-for="(c, i) in columns" :key="i" :class="{ faded: !c.live }">
      <div class="k">{{ c.name }}</div>
      <div class="v">{{ c.soc === null ? '—' : `${c.soc} %` }}</div>
      <div class="meter" :class="{ low: (c.soc ?? 0) <= 20 }"><i :style="{ width: `${c.soc ?? 0}%` }"></i></div>
      <div class="when">{{ c.note }}</div>
    </div>
  </div>
  <div v-else-if="live" class="nums" data-block="wallCharge">
    <div>
      <div class="k">{{ tr`Заряд` }}</div>
      <div class="v">{{ soc }} %</div>
      <div class="meter" :class="{ low: soc <= 20 }"><i :style="{ width: `${soc}%` }"></i></div>
    </div>
    <div v-if="big">
      <div class="k">{{ big.label }}</div>
      <div class="v eta" :class="{ long: big.value.length > 14 }">{{ big.value }}</div>
    </div>
  </div>
</template>

<style scoped>
.nums { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr)); gap: clamp(20px, 5cqmin, 56px); }
.k { font-size: clamp(15px, 2.8cqmin, 26px); color: var(--muted); }
.v { margin-top: 4px; font: 800 clamp(72px, 18cqmin, 200px) / 1 var(--display); letter-spacing: -0.02em; }
.v.eta { font-size: clamp(52px, 13cqmin, 150px); }
.v.eta.long { font-size: clamp(36px, 8cqmin, 92px); } /* «the day after tomorrow 09:58»: a word as long as its column */
.meter { height: clamp(10px, 1.8cqmin, 20px); margin-top: clamp(10px, 2cqmin, 20px); border-radius: 99px; background: var(--raised); overflow: hidden; }
.meter i { display: block; height: 100%; background: var(--ok-fill); }
.meter.low i { background: var(--err-fill); }
.cols { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr)); gap: clamp(20px, 5cqmin, 56px); }
.cols .v { font-size: clamp(56px, 12cqmin, 140px); }
.cols .faded { filter: var(--stale); }
.when { margin-top: clamp(8px, 1.6cqmin, 16px); font-size: clamp(18px, 3.6cqmin, 36px); font-weight: 600; color: var(--text-2); }
</style>
