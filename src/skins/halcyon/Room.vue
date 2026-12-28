<script setup lang="ts">
// The room at the foot of «Зараз»: with power the lamp under the ceiling and the town outside are lit; without it only
// what the station feeds. The part of the day is at the window, the charge is the bar on the station. Whether there is
// power nobody has seen — the curtains are drawn and the station, if there is one, sleeps. What is given inside lies on
// the floor.
import { computed, useId } from 'vue'
import type { DayPart, Mood } from './scene'
import StationPic from './StationPic.vue'
import { tr } from '../../i18n/tr'

/** power: null — not seen. mood: null — no station yet. fed: who takes watts from the station now. */
const props = defineProps<{ power: boolean | null; part: DayPart; charge?: number; mood: Mood | null; fed: { usb: number; ac: number; lamp: number } }>()
const id = useId()

const said = computed(() => {
  const { usb, ac, lamp } = props.fed
  const list = [usb && `USB ${usb} W`, ac && tr`розетки ${ac} W`, lamp && tr`лампа ${lamp} W`].filter(Boolean)
  return list.length ? tr`Від станції живляться: ${list.join(', ')}` : tr`Станція зараз нічого не живить`
})
// The town: x, width, height, columns and rows of windows.
const TOWN = [[0, 34, 44, 2, 2], [36, 40, 74, 3, 5], [82, 30, 50, 2, 3], [116, 36, 66, 3, 4], [156, 34, 40, 2, 2]]
const windows = TOWN.flatMap(([x, w, h, cols, rows]) =>
  Array.from({ length: cols * rows }, (_, i) => ({ x: x + (w - cols * 11 + 4) / 2 + (i % cols) * 11, y: 132 - h + Math.floor(i / cols) * 13 })))
const STARS = Array.from({ length: 16 }, (_, i) => ({ x: (i * 67) % 188, y: 6 + ((i * 29) % 46), r: i % 3 ? 0.7 : 1.1 }))
</script>

<template>
  <div class="room" :class="[part, { power, unseen: power === null }]">
    <div class="art">
      <svg class="pic" viewBox="40 100 650 190" preserveAspectRatio="xMidYMax" v-bind="power === null ? { 'aria-hidden': true } : { role: 'img', 'aria-label': said }">
        <defs>
          <linearGradient :id="`${id}-sky`" x2="0" y2="1"><stop class="sky1" /><stop offset="1" class="sky2" /></linearGradient>
          <linearGradient :id="`${id}-cone`" x2="0" y2="1"><stop stop-color="#ffe7a3" stop-opacity=".95" /><stop offset="1" stop-color="#ffe7a3" stop-opacity="0" /></linearGradient>
          <clipPath :id="`${id}-pane`"><rect width="190" height="124" /></clipPath>
        </defs>
        <rect class="floor" x="-900" y="284" width="2400" height="20" />
        <g class="window">
          <g transform="translate(196 112)" :clip-path="`url(#${id}-pane)`">
            <rect width="190" height="124" :fill="`url(#${id}-sky)`" />
            <template v-if="part === 'night'"><circle v-for="(s, i) in STARS" :key="i" class="star" :cx="s.x" :cy="s.y" :r="s.r" /></template>
            <circle class="sun" :cx="part === 'morning' ? 34 : 152" :cy="part === 'day' ? 24 : 34" r="10" />
            <rect v-for="[x, w, h] in TOWN" :key="x" class="house" :x="x" :y="124 - h" :width="w" :height="h" />
            <rect v-for="(w, i) in windows" :key="i" class="lights" :x="w.x" :y="w.y" width="7" height="8" rx="1" />
          </g>
          <template v-if="power === null"><path class="curtain" d="M190 106h102q-8 70 2 130H190ZM392 106H292q8 70-2 130h102Z" /><path class="fold" d="M212 108v126M236 108v126M262 108q-4 66 0 126M370 108v126M346 108v126M320 108q4 66 0 126" /></template>
          <path class="frame" fill-rule="evenodd" d="M188 104h206v140H188Zm8 8v124h190V112Zm91 0h7v124h-7Z" /><rect class="frame" x="180" y="242" width="222" height="8" rx="3" />
        </g>
        <g v-if="power !== null">
          <path v-if="power" class="light" d="M108 128L36 284H188Z" :fill="`url(#${id}-cone)`" />
          <path class="cord" d="M110 0V118" /><path class="dark" d="M90 132q3-16 20-16t20 16Z" /><circle class="bulb" cx="110" cy="133" r="5" />
        </g>
        <path v-if="fed.usb" class="cable" d="M438 278q26 8 36-14 6-18 24-31" />
        <path v-if="fed.ac" class="cable" d="M438 282q100 14 192 3" />
        <path v-if="fed.ac" class="light" d="M626 190L590 288H690L656 190Z" :fill="`url(#${id}-cone)`" />
        <path class="leg" d="M641 190V285M625 285h32" /><path class="shade" :class="{ lit: fed.ac }" d="M628 162h26l12 30h-50Z" />
        <rect class="dark" x="470" y="232" width="132" height="7" rx="3" /><path class="leg" d="M482 239V285M590 239V285" />
        <path class="lap" d="M486 200h48v30h-48Z" /><path class="glass" :class="{ lit: fed.usb }" d="M491 204h38v21h-38Z" /><path class="frame" d="M478 229h64v4h-64Z" />
        <g class="cat"><path d="M550 232q-3-19 17-20 25-1 26 20Z" /><circle cx="555" cy="223" r="8.5" /><path d="M547 219l1-9 6 5ZM557 215l5-6 2 9Z" /><path class="tail" d="M592 230q10-1 8-9" /></g>
        <text v-if="fed.usb" class="says" x="510" y="192">USB {{ fed.usb }} W</text>
        <text v-if="fed.ac" class="says" x="636" y="154">{{ tr`розетки ${fed.ac} W` }}</text>
        <StationPic v-if="mood" x="356" y="225" width="86" height="64" :mood="mood" :charge="charge" :lamp="fed.lamp > 0" />
      </svg>
    </div>
    <div class="below"><slot /></div>
  </div>
</template>

<style scoped>
/* The colours by the part of the day: they are of the picture, not of the palette. */
.morning { --sky-1: #f4cfc0; --sky-2: #fdeede; --house: #ab95a4; --off: #816e82; --frame: #fffaf6; --wall: #f1e3da; --floor: #c9b3ac; --dark: #8b6f80; --says: #4a3743; }
.day { --sky-1: #b5dcf6; --sky-2: #eaf5fd; --house: #97acc4; --off: #6d839d; --frame: #ffffff; --wall: #dce7f2; --floor: #aab9c9; --dark: #5f7390; --says: #26374d; }
.evening { --sky-1: #a3a5e0; --sky-2: #fbc9ab; --house: #6a649b; --off: #413e69; --frame: #ded8ee; --wall: #b9acd0; --floor: #7a72a4; --dark: #45406f; --says: #1f1b3d; }
.night { --sky-1: #1a2045; --sky-2: #3b467c; --house: #222b55; --off: #11172f; --frame: #8f9ac9; --wall: #3a4577; --floor: #28315e; --dark: #171d3e; --says: #f1f3ff; --cat: #0f1430; }

.room { display: flex; flex-direction: column; flex: 1; overflow: hidden; }
.art { position: relative; flex: 1; min-height: calc(185px + var(--grow, 0px)); background: var(--wall); -webkit-mask: var(--fade); mask: var(--fade); --fade: linear-gradient(transparent, rgb(0 0 0 / 0.35) 14px, rgb(0 0 0 / 0.8) 32px, #000 50px); }
.below { background: var(--floor); }
.pic { position: absolute; right: 0; bottom: 0; width: 100%; height: 100%; max-height: 330px; overflow: visible; }
/* A dark page: the light hours are dimmed, not what lies on the floor. */
:root[data-theme='dark'] .room:not(.night) .art { filter: brightness(0.75); }
:root[data-theme='dark'] .room:not(.night) .below { background: color-mix(in srgb, var(--floor) 75%, #000); }
:root[data-theme='dark'] .night { --wall: #28315f; --floor: #1c2449; --frame: #6f7bb0; }
:root[data-palette='monochrome'] .room { filter: grayscale(1); }

.sky1 { stop-color: var(--sky-1); }
.sky2 { stop-color: var(--sky-2); }
.floor { fill: var(--floor); }
.star { fill: #fff; opacity: 0.8; }
.sun { fill: #fff3c9; }
.evening .sun { fill: #ffd9a6; }
.night .sun { fill: #f4efd6; }
.house { fill: var(--house); }
.lights { fill: var(--off); transition: fill 0.8s; }
.power .lights { fill: #ffdf94; }
.frame { fill: var(--frame); }
.dark { fill: var(--dark); }
.cord { stroke: var(--dark); stroke-width: 2; }
.leg { fill: none; stroke: var(--dark); stroke-width: 3.6; }
.bulb { fill: var(--off); }
.power .bulb { fill: #ffd86f; }
.light { opacity: 0.65; }
.day .light { opacity: 0.85; }
.shade { fill: var(--frame); }
.shade.lit { fill: #ffdf94; }
.lap { fill: #2d3340; }
.glass { fill: #151b2b; }
.glass.lit { fill: #8fd6ff; }
.curtain { fill: color-mix(in srgb, var(--frame) 72%, var(--wall)); }
.fold { fill: none; stroke: var(--wall); stroke-width: 2; }
.cat { fill: var(--cat, #2b3047); transform-origin: 570px 232px; animation: breath 3.6s ease-in-out infinite; }
.tail { fill: none; stroke: var(--cat, #2b3047); stroke-width: 4; stroke-linecap: round; }
.cable { fill: none; stroke: #ffb52e; stroke-width: 2.4; stroke-linecap: round; stroke-dasharray: 5 7; animation: run 0.8s linear infinite; }
.says { fill: var(--says); font-size: 13px; font-weight: 640; text-anchor: middle; }

/* A phone: the right half of the room at its full size, the window moved in over the station. */
@container (max-width: 480px) {
  .pic { width: 180%; }
  .window { transform: translate(220px, 48px) scale(0.62); }
}
@container (max-width: 350px) { .says { font-size: 15px; } }
@keyframes run { to { stroke-dashoffset: -12; } }
@keyframes breath { 50% { transform: scaleY(1.05); } }
@media (prefers-reduced-motion: reduce) { .cat, .cable { animation: none; } .lights { transition: none; } }
</style>
