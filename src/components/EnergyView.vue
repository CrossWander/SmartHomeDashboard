<script setup lang="ts">
// "Енергія": what the station gave and took by day, how long the grid was off, the latest outages.
// Counted from the minutes the site recorded: while it is closed nothing is recorded, and that is said.
// Each card is a block of its own (they can stand on «Огляд» too); this page keeps them in this order.
import EnergyBattery from './energy/EnergyBattery.vue'
import EnergyCost from './energy/EnergyCost.vue'
import EnergyLosses from './energy/EnergyLosses.vue'
import EnergyMonths from './energy/EnergyMonths.vue'
import EnergyToday from './energy/EnergyToday.vue'
import EnergyWeek from './energy/EnergyWeek.vue'
import OutagesCard from './OutagesCard.vue'
import { tr } from '../i18n/tr'
</script>

<template>
  <EnergyToday />
  <EnergyWeek />
  <EnergyMonths />
  <EnergyLosses />
  <EnergyCost />
  <EnergyBattery />
  <OutagesCard />

  <p class="sub">{{ tr`Потік енергії всього дому — сонце, мережа, інвертор — з’явиться з Home Assistant.` }}</p>
</template>

<style scoped>
.sub { margin: 0; font-size: 14px; color: var(--muted); }
</style>
