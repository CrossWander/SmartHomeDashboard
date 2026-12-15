<script setup lang="ts">
// "Настінний екран": an old phone or tablet on the wall shows from across the room whether there is power,
// the charge and how long it lasts. The screen stays on, and while the page is open the scenarios keep working.
import { onMounted, onUnmounted, ref } from 'vue'
import { useStation } from '../devices/core/stations'
import { keepScreenOn, type Awake } from '../devices/core/wakeLock'
import ConnectionBar from './ConnectionBar.vue'
import WallCharge from './wall/WallCharge.vue'
import WallClock from './wall/WallClock.vue'
import WallFlow from './wall/WallFlow.vue'
import WallHeadline from './wall/WallHeadline.vue'

const { live: current } = useStation()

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
  <div class="wall" @click="awake === 'off' && screen?.retry()">
    <div class="page">
      <header>
        <WallClock />
        <div class="tools">
          <button v-if="canFull && !full" type="button" class="ghost" @click="goFull">На весь екран</button>
          <a class="secondary" href="#">Вийти</a>
        </div>
      </header>

      <ConnectionBar v-if="!current" />

      <main>
        <WallHeadline />
        <WallCharge />
        <WallFlow />
      </main>

      <footer class="note">
        {{
          awake === 'on'
            ? 'Екран не гасне, і сценарії працюють, поки ця сторінка відкрита.'
            : `${awake === 'off' ? 'Торкніться екрана, щоб він не гас.' : 'Цей браузер не тримає екран увімкненим — вимкніть автоблокування в налаштуваннях пристрою.'} Сценарії працюють, поки сторінка відкрита.`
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
</style>
