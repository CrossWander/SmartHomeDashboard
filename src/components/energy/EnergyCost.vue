<script setup lang="ts">
// «Вартість зарядки»: what charging from the grid cost this week, with the tariff and its zones set here.
import { computed } from 'vue'
import { costCard, gridKWh, parseTariff, tariff, zones } from '../../devices/core/cost'
import { losses, overall } from '../../devices/core/losses'
import { useStation } from '../../devices/core/stations'
import { useMinute } from './shared'
import { num, tr } from '../../i18n/tr'

const { history, driver } = useStation()
const now = useMinute()
const cost = computed(() => costCard(gridKWh(history.value, now.value), parseTariff(tariff.value), overall(losses(history.value, driver.capacityWh)), zones.value))
const hh = (h: number) => `${String(h).padStart(2, '0')}:00`
// A new zone: the night first, as two-zone meters have it, then the morning peak of three-zone ones.
const addZone = () => zones.value.push(zones.value.length ? { from: 8, to: 11, uah: '' } : { from: 23, to: 7, uah: '' })
</script>

<template>
  <section class="card en" aria-labelledby="cost-h">
    <h2 id="cost-h">{{ tr`Вартість зарядки` }}</h2>
    <div class="stats">
      <div v-for="(s, i) in cost.stats" :key="i"><div class="k">{{ s.k }}</div><div class="v">{{ s.v }}</div><div class="n">{{ s.n }}</div></div>
    </div>
    <p v-for="(z, i) in cost.zones" :key="i" class="zones">{{ z }}</p>
    <div class="tariff">
      <label for="tariff">{{ tr`Тариф, грн за kWh` }}</label>
      <input id="tariff" v-model.lazy="tariff" type="text" inputmode="decimal" maxlength="6" :placeholder="num(4.32, 2)" />
    </div>
    <fieldset class="zone-list">
      <legend>{{ tr`Зони з іншою ціною` }}</legend>
      <div v-for="(z, i) in zones" :key="i" class="zone">
        <span>{{ tr`з` }}</span>
        <select v-model.number="z.from" :aria-label="tr`Зона ${i + 1}: з`">
          <option v-for="h in 24" :key="h" :value="h - 1">{{ hh(h - 1) }}</option>
        </select>
        <span>{{ tr`до` }}</span>
        <select v-model.number="z.to" :aria-label="tr`Зона ${i + 1}: до`">
          <option v-for="h in 24" :key="h" :value="h - 1">{{ hh(h - 1) }}</option>
        </select>
        <input
          v-model.lazy="z.uah"
          type="text"
          inputmode="decimal"
          maxlength="6"
          :aria-label="tr`Зона ${i + 1}: грн за kWh`"
          :aria-invalid="z.uah.trim() !== '' && parseTariff(z.uah) === null"
        />
        <span>{{ tr`грн` }}</span>
        <button type="button" class="ghost x" :aria-label="tr`Прибрати зону ${hh(z.from)}–${hh(z.to)}`" @click="zones.splice(i, 1)">✕</button>
      </div>
      <button type="button" class="ghost" @click="addZone">{{ tr`+ Додати зону` }}</button>
      <p class="hint">{{ tr`Без зон — один тариф на всю добу. Години поза зонами — за основним тарифом.` }}</p>
    </fieldset>
    <p class="note">{{ cost.note }}</p>
  </section>
</template>

<style scoped>
.zones { margin: 14px 0 0; font-size: 14px; }
.tariff { display: flex; align-items: center; gap: 12px; margin-top: 14px; font-size: 14px; color: var(--muted); }
.tariff input { width: 100px; min-height: 44px; padding: 0 14px; border-radius: 10px; border: 1px solid var(--line-2); background: var(--bg); color: var(--text); font: 600 17px var(--display); }
.zone-list { display: flex; flex-direction: column; align-items: flex-start; gap: 8px; margin: 14px 0 0; padding: 0; border: 0; font-size: 14px; color: var(--muted); }
.zone-list legend { padding: 0; margin-bottom: 8px; }
.zone { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.zone select, .zone input { min-height: 44px; padding: 0 10px; border-radius: 10px; border: 1px solid var(--line-2); background: var(--bg); color: var(--text); font: 600 15px var(--display); }
.zone input { width: 80px; }
.zone input[aria-invalid='true'] { border-color: var(--err); }
.x { min-width: 44px; padding: 0; }
.hint { margin: 0; font-size: 13px; }
</style>
