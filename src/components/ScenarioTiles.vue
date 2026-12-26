<script setup lang="ts">
// «Сценарії» on Огляд: the four main notifications of the site as tiles, a tap switches one on or off. All nine, with
// their thresholds, are on «Налаштування». They are the site's own: nothing here goes to the station.
import { computed } from 'vue'
import { known, permission, useScenarios } from '../devices/core/scenarios'
import { telegram } from '../devices/core/telegram'
import HalcyonIcon from '../skins/halcyon/HalcyonIcon.vue'
import { tr } from '../i18n/tr'

const TILES = [
  { id: 'grid-lost', title: tr`Світло зникло`, icon: 'bulboff' },
  { id: 'grid-back', title: tr`Світло є¦сповіщення`, icon: 'bulb' },
  { id: 'low', title: tr`Мало заряду`, icon: 'batt' },
  { id: 'charged', title: tr`Повний заряд`, icon: 'bolt' },
] as const
const { rules } = useScenarios()
const tiles = computed(() =>
  TILES.map((t) => {
    const rule = rules.value.find((r) => r.id === t.id)!
    const c = rule.when[0]
    // An emptied field in «Налаштування»: the rule is on, and never fires.
    const on = !known(c) ? tr`вкажіть поріг` : c.kind === 'socBelow' ? tr`нижче ${c.pct}\u00a0%` : tr`увімкнено`
    return { ...t, rule, sub: rule.on ? on : tr`вимкнено` }
  }),
)
const mute = computed(() => permission.value !== 'granted' && !telegram.value.chat)
</script>

<template>
  <section class="card" aria-labelledby="tiles-h">
    <div class="head">
      <h2 id="tiles-h">{{ tr`Сценарії` }}</h2>
      <span class="side">{{ tr`${tiles.filter((t) => t.rule.on).length} з ${tiles.length} увімкнено ·` }} <a href="#site" :aria-label="tr`Усі сценарії`">{{ tr`усі` }}</a></span>
    </div>
    <div class="tiles">
      <button v-for="t in tiles" :key="t.id" type="button" :aria-pressed="t.rule.on" @click="t.rule.on = !t.rule.on">
        <HalcyonIcon :name="t.icon" :size="18" />
        <span><b>{{ t.title }}</b>{{ ' ' }}<small>{{ t.sub }}</small></span>
      </button>
    </div>
    <p v-if="mute" class="mute">{{ tr`Сповіщення ще не дозволені — нічого не прийде.` }} <a href="#site">{{ tr`Дозволити` }}</a></p>
  </section>
</template>

<style scoped>
.card { container-type: inline-size; display: flex; flex-direction: column; gap: 14px; padding: 20px; }
.head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 4px 10px; }
h2 { font-size: 17px; font-weight: 620; }
.side { font-size: 13px; color: var(--muted); }
.side a { padding: 14px 0; } /* a finger has the height of a button to hit */
.tiles { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.tiles button { display: flex; align-items: flex-start; gap: 10px; min-height: 60px; padding: 12px; border-radius: 16px; background: var(--surface-3); color: var(--text); text-align: left; }
.tiles button[aria-pressed='true'] { background: var(--accent); color: var(--ink); }
.tiles svg { margin-top: 1px; }
.tiles b { display: block; font-size: 14px; font-weight: 600; }
.tiles small { display: block; margin-top: 2px; font-size: 12px; font-weight: 400; }
.tiles button:not([aria-pressed='true']) :is(svg, small) { color: var(--muted); }
.mute { margin: 0; font-size: 13px; color: var(--muted); }
@container (min-width: 620px) { .tiles { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
</style>
