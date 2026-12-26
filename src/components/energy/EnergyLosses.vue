<script setup lang="ts">
// «Втрати за тиждень»: what the station spent on itself rather than gave to the appliances.
import { computed } from 'vue'
import { lossCard, losses } from '../../devices/core/losses'
import { useStation } from '../../devices/core/stations'
import './energy.css'
import { tr } from '../../i18n/tr'

const { history, driver } = useStation()
const loss = computed(() => lossCard(losses(history.value, driver.capacityWh)))
</script>

<template>
  <section class="card en" aria-labelledby="loss-h">
    <h2 id="loss-h">{{ tr`Втрати за тиждень` }}</h2>
    <div class="stats">
      <div v-for="(s, i) in loss.stats" :key="i"><div class="k">{{ s.k }}</div><div class="v">{{ s.v }}</div><div class="n">{{ s.n }}</div></div>
    </div>
    <p class="note">{{ loss.note }}</p>
  </section>
</template>
