<script setup lang="ts">
// «Якщо поставити на зарядку зараз»: a chip a power, the one set in the station outlined, the one that fills it green.
import type { ChargePlan } from '../../devices/core/hourly'
import { tr } from '../../i18n/tr'

defineProps<{ plans: ChargePlan[] }>()
</script>

<template>
  <div v-for="(p, i) in plans" :key="i" class="plan">
    <p v-if="p.charging">{{ p.charging }}</p>
    <template v-else>
      <p>{{ tr`Якщо поставити ${p.who} на зарядку зараз, до відключення` }} <b>{{ p.by }}</b> {{ tr`вона набере:` }}</p>
      <ul>
        <li v-for="(s, k) in p.steps" :key="k" :class="{ set: s.set, full: s.full }"><small>{{ s.w }}</small><b>{{ s.soc }}</b></li>
      </ul>
      <p class="note">{{ p.note }}</p>
    </template>
  </div>
</template>

<style scoped>
.plan { display: flex; flex-direction: column; gap: 10px; padding: 14px 16px; border-radius: 14px; border: 1px solid var(--line); }
.plan p { margin: 0; font-size: 15px; color: var(--text-2); }
.plan p b { color: var(--text); }
.plan ul { display: flex; flex-wrap: wrap; gap: 8px; margin: 0; padding: 0; list-style: none; }
.plan li { display: flex; flex-direction: column; gap: 2px; min-width: 104px; padding: 8px 14px; border-radius: 12px; background: var(--raised); }
.plan li small { font-size: 12px; color: var(--muted); }
.plan li b { font-family: var(--display); font-size: 18px; font-weight: 700; }
.plan li.full b { color: var(--ok); }
.plan li.set { box-shadow: inset 0 0 0 1px var(--glow-info, #3B4A66); }
.plan .note { font-size: 13px; color: var(--muted); }
</style>
