<script setup lang="ts">
// "Настінний екран": an old phone or tablet on the wall shows from across the room whether there is power,
// the charge and how long it lasts. The screen stays on, and while the page is open the scenarios keep working.
import { computed, onMounted, onUnmounted, ref } from 'vue'
import AddBlock from '../blocks/AddBlock.vue'
import WallCanvas from '../blocks/WallCanvas.vue'
import { clampBox, MIDDLE, seedWall, wallLayout, type WallPlaced } from '../blocks/wall'
import { useStation } from '../devices/core/stations'
import { keepScreenOn, type Awake } from '../devices/core/wakeLock'
import HalcyonIcon from '../skins/halcyon/HalcyonIcon.vue'
import { activeSkin, wallView } from '../skins/skins'
import ConnectionBar from './ConnectionBar.vue'
import { useWall } from './wall/useWall'
import { tr } from '../i18n/tr'

const { live: current } = useStation()
const { home } = useWall()
// The skin's wall: the clock beside the buttons, the rest under them; where each stands, the skin's styles say.
const parts = computed(() => activeSkin.value.wall.map((id) => ({ id, component: wallView(activeSkin.value, id)!.component })))
const icons = computed(() => activeSkin.value.id === 'halcyon')

// Laid out freely once edited (wallLayout); till then today's wall. The first edit starts from today's parts, measured
// on the screen. Edits go to a draft: «Готово» keeps it, «Скасувати» drops it, «Повернути як було» drops the layout.
const wall = ref<HTMLElement>()
const on = ref(false)
const up = ref(false) // the edit bar at the top of the screen
const draft = ref<WallPlaced[]>([])
const shown = computed(() => (on.value ? draft.value : wallLayout.value))
function edit() {
  const r = wall.value!.getBoundingClientRect()
  const down = wall.value!.querySelector('.page')!.scrollTop // on a phone the button is under the blocks
  const seen = [...wall.value!.querySelectorAll<HTMLElement>('[data-block]')].map((el) => {
    const b = el.getBoundingClientRect()
    return { block: el.dataset.block!, left: b.left - r.left, top: b.top - r.top + down, width: b.width, height: b.height }
  })
  draft.value = wallLayout.value ?? seedWall(seen, { w: r.width, h: r.height }, activeSkin.value.wall)
  on.value = true
}
function done() {
  wallLayout.value = draft.value
  on.value = false
}
function reset() {
  if (!confirm(tr`Повернути стіну як була?`)) return
  wallLayout.value = null
  on.value = false
}
// A new block in the middle of the screen, over the others.
const addBlock = (id: string) => (draft.value = [...draft.value, clampBox({ block: id, ...MIDDLE })])

const awake = ref<Awake>('off')
let screen: ReturnType<typeof keepScreenOn> | undefined
onMounted(() => (screen = keepScreenOn((a) => (awake.value = a))))
onUnmounted(() => {
  screen?.stop()
  if (document.fullscreenElement) void document.exitFullscreen()
})

// Full screen hides the browser's bars; iPhone has no full screen for a page.
const canFull = typeof document.documentElement.requestFullscreen === 'function'
const full = ref(false)
const onFull = () => (full.value = !!document.fullscreenElement)
onMounted(() => document.addEventListener('fullscreenchange', onFull))
onUnmounted(() => document.removeEventListener('fullscreenchange', onFull))
const goFull = () => void document.documentElement.requestFullscreen().catch(() => {})
</script>

<template>
  <!-- A tap anywhere asks for the screen lock again: some browsers grant it only after one. -->
  <!-- The wall is its blocks' container, the size of the screen: their text is measured in cqmin, as it was in vmin. -->
  <div ref="wall" class="wall" :class="[`mood-${home.banner.tone}`, { free: shown }]" @click="awake === 'off' && screen?.retry()">
    <WallCanvas v-if="shown" :list="shown" :editing="on" @change="(l) => (draft = l)" />
    <div class="page">
      <header>
        <component :is="parts[0].component" v-if="!shown" />
        <div v-if="!on" class="tools">
          <button type="button" class="ghost" @click="edit"><HalcyonIcon v-if="icons" name="pen" :size="17" />{{ tr`Змінити` }}</button>
          <button v-if="canFull && !full" type="button" class="ghost" @click="goFull"><HalcyonIcon v-if="icons" name="expand" :size="17" />{{ tr`На весь екран` }}</button>
          <a class="secondary" href="#"><HalcyonIcon v-if="icons" name="exit" :size="17" />{{ tr`Вийти¦стіна` }}</a>
        </div>
      </header>

      <ConnectionBar v-if="!current" />

      <main v-if="!shown">
        <component :is="p.component" v-for="p in parts.slice(1)" :key="p.id" />
      </main>

      <!-- At the bottom, where today's wall has only its note; ⇅ takes it up when a block is under it. -->
      <div v-if="on" class="edit" :class="{ up }" role="toolbar" :aria-label="tr`Розкладка стіни`">
        <button type="button" @click="done">{{ tr`Готово` }}</button>
        <button type="button" class="ghost" @click="on = false">{{ tr`Скасувати` }}</button>
        <button type="button" class="ghost" @click="reset">{{ tr`Повернути як було` }}</button>
        <button type="button" class="ghost" :aria-label="up ? tr`Панель униз` : tr`Панель нагору`" @click="up = !up">⇅</button>
        <AddBlock :on="draft.map((p) => p.block)" @add="addBlock" />
      </div>

      <footer v-else class="note">
        {{
          awake === 'on'
            ? tr`Екран не гасне, і сценарії працюють, поки ця сторінка відкрита.`
            : awake === 'off'
              ? tr`Торкніться екрана, щоб він не гас. Сценарії працюють, поки сторінка відкрита.`
              : tr`Цей браузер не тримає екран увімкненим — вимкніть автоблокування в налаштуваннях пристрою. Сценарії працюють, поки сторінка відкрита.`
        }}
      </footer>
    </div>
  </div>
</template>

<style scoped>
.wall {
  position: fixed;
  inset: 0;
  z-index: 10;
  container-type: size;
  background: var(--bg);
}
/* Halcyon's wall grows and shrinks as one picture. --u is a pixel of its mockup, 1280 × 900; --s the same for the smaller
   texts, which on a phone shrink less. Lengths, so a block that is a container itself still gets the wall's, not its own. */
@property --u { syntax: '<length>'; inherits: true; initial-value: 1px; }
@property --s { syntax: '<length>'; inherits: true; initial-value: 1px; }
.wall > * { --u: min(100cqw / 1280, 100cqh / 900); --s: var(--u); }
@container (orientation: portrait) { .wall > * { --u: min(100cqw / 768, 100cqh / 1112); } }
@container (orientation: portrait) and (max-width: 599px) { .wall > * { --u: calc(100cqw / 610); --s: calc(100cqw / 490); } }
.page {
  height: 100%;
  overflow: auto;
  display: flex;
  flex-direction: column;
  gap: clamp(16px, 4vmin, 40px);
  padding: clamp(16px, 4vmin, 48px);
}
header { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 12px; }
.tools { display: flex; gap: 8px; }
main { flex: 1; display: flex; flex-direction: column; justify-content: center; gap: clamp(20px, 5vmin, 48px); }
footer { font-size: 13px; }
/* Laid out freely: the bar and the note over the blocks; only the bar's buttons and the connection take a touch. */
.free .page { position: absolute; inset: 0; overflow: hidden; pointer-events: none; }
.free .page > :not(header, footer), .free header > * { pointer-events: auto; }
.free .tools, .edit { margin-left: auto; }
.edit { margin-top: auto; }
.edit.up { order: -1; margin-top: 0; }
.free footer { margin-top: auto; }
.edit { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; max-width: min(100%, 760px); max-height: 80vh; overflow: auto; padding: 8px; border-radius: 14px; background: var(--surface-solid); border: 1px solid var(--line-2); box-shadow: 0 6px 20px rgb(0 0 0 / 0.25); }
.edit :deep(.add) { flex-basis: 100%; padding: 8px; }
</style>
