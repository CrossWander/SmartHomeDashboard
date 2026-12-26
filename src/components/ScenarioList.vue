<script setup lang="ts">
// The nine notifications as rows on the site's «Налаштування»: what, and the state now, a switch and the threshold as a field in
// the row.
import { computed } from 'vue'
import { useScenarioCtx } from '../devices/core/overview'
import { known, ruleState, useScenarios, type Rule } from '../devices/core/scenarios'
import { useStation } from '../devices/core/stations'
import { tr } from '../i18n/tr'

defineProps<{ mode: 'simple' | 'detail' }>()
const { rules, firedAt, since } = useScenarios()
const ctx = useScenarioCtx()
const id = useStation().id // when the rules last fired and since when they hold: this station's

// The words around the row's number; field: which number it has, if any.
const ROW: Record<string, { before: string; after?: string; field?: 'pct' | 'min'; max?: number }> = {
  fault: { before: tr`Станція повідомила про помилку` },
  low: { before: tr`Заряд станції нижче`, after: '%', field: 'pct', max: 100 },
  'grid-lost': { before: tr`Зникло світло` },
  'grid-back': { before: tr`Повернулося світло — мережа є`, after: tr`хв поспіль`, field: 'min', max: 1440 },
  charged: { before: tr`Станцію заряджено до межі` },
  short: { before: tr`Станція не дотягне до світла за графіком` },
  'outage-soon': { before: tr`За`, after: tr`хв за графіком зникне світло`, field: 'min', max: 1440 },
  'sockets-idle': { before: tr`Розетки ввімкнені, але нічого не беруть`, after: tr`хв поспіль`, field: 'min', max: 1440 },
  link: { before: tr`Немає зв’язку зі станцією¦хвилин`, after: tr`хв`, field: 'min', max: 1440 },
}
const cond = (r: Rule) => r.when[0] as unknown as Record<string, number | ''>
const label = (r: Rule) => {
  const row = ROW[r.id]
  return [row.before, row.field ? cond(r)[row.field] : '', row.after].filter((x) => x !== '' && x !== undefined).join(' ')
}
// The field keeps only its unit on its line («30 хв»); the rest of the words wrap on a phone.
const unit = (after?: string) => after?.split(' ')[0]
const tail = (after?: string) => after?.split(' ').slice(1).join(' ')
const rows = computed(() => rules.value.map((r) => ({ r, row: ROW[r.id], ok: known(r.when[0]), st: ruleState(r, firedAt.value[id.value ?? '']?.[r.id] ?? null, since.value[id.value ?? '']?.[r.id] ?? null, ctx.value) })))
</script>

<template>
  <div class="list">
    <div v-for="{ r, row, ok, st } in rows" :key="r.id" class="scn">
      <div class="what">
        <div v-if="row.field" class="t">
          <label :for="`scn-${r.id}`">{{ row.before }}</label>
          <span class="val"><input :id="`scn-${r.id}`" v-model.number="cond(r)[row.field]" type="number" min="0" :max="row.max" class="num" :aria-invalid="!ok" />{{ unit(row.after) }}</span>
          <span v-if="tail(row.after)">{{ tail(row.after) }}</span>
        </div>
        <div v-else class="t">{{ label(r) }}</div>
        <div v-if="!ok" class="st bad" role="status">{{ tr`Вкажіть число від 0 до ${row.max} — інакше не спрацює.` }}</div>
        <div v-else class="st" :class="st.tone">{{ st.text }}</div>
        <div v-if="mode === 'detail'" class="id">{{ tr`${r.id} · ${JSON.stringify(r.when[0])} · не частіше разу на ${r.everyMin || 0} хв` }}</div>
      </div>
      <button type="button" class="switch" role="switch" :aria-checked="r.on" :aria-label="label(r)" @click="r.on = !r.on"></button>
    </div>
    <slot />
  </div>
</template>

<style scoped>
.list { display: flex; flex-direction: column; border-radius: 16px; overflow: hidden; border: 1px solid var(--line); background: var(--surface); }
.scn, .list :slotted(.scn) { display: flex; align-items: center; gap: 16px; padding: 14px 18px; border-bottom: 1px solid var(--line); }
.list > :last-child, .list > :slotted(:last-child) { border-bottom: 0; }
.what { flex: 1; min-width: 0; }
.t { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; font-weight: 600; font-size: 15px; }
/* The field and its unit stay on one line; the words after the unit wrap. */
.val { display: inline-flex; align-items: center; gap: 8px; white-space: nowrap; }
.num { width: 76px; min-height: 40px; padding: 0 10px; border-radius: 10px; border: 1px solid var(--line-2); background: var(--bg); color: var(--text); font: 600 15px 'Inter Variable', sans-serif; }
.num[aria-invalid='true'] { border-color: var(--err); }
.st { margin-top: 4px; font-size: 13px; color: var(--text-2); }
.st.warn { color: var(--warn); }
.st.muted { color: var(--muted); }
.st.bad { color: var(--err); }
.id { margin-top: 4px; font-family: ui-monospace, Consolas, monospace; font-size: 12px; color: var(--muted-2); overflow-wrap: anywhere; }
</style>
