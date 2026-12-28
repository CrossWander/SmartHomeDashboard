<script setup lang="ts">
// The station drawn: its screen is a face, its ports and its lamp are lit as they are now. With charge given, a bar of
// it stands in the place of the ports, for a small picture.
import { useId } from 'vue'
import type { Mood } from './scene'

defineProps<{ mood: Mood; usb?: boolean; ac?: boolean; dc?: boolean; lamp?: boolean; charge?: number }>()
const id = useId()
</script>

<template>
  <svg class="st" :class="mood" viewBox="0 0 178 132" aria-hidden="true">
    <defs><linearGradient :id="id"><stop stop-color="#ffe08a" stop-opacity=".9" /><stop offset="1" stop-color="#ffe08a" stop-opacity="0" /></linearGradient></defs>
    <path v-if="lamp" class="beam" d="M164 34L214 10V78L164 54Z" :fill="`url(#${id})`" />
    <path class="hand" d="M44 16V8q0-5 5-5h80q5 0 5 5v8" />
    <rect class="side" x="8" y="14" width="162" height="106" rx="16" /><rect class="body" x="20" y="14" width="138" height="106" rx="12" />
    <rect class="side" x="26" y="119" width="22" height="7" rx="3" /><rect class="side" x="130" y="119" width="22" height="7" rx="3" />
    <rect class="screen" x="38" y="24" width="102" height="48" rx="9" />
    <g class="face">
      <path v-if="mood === 'happy'" d="M59 46q8-11 16 0M103 46q8-11 16 0" />
      <path v-else-if="mood === 'asleep'" d="M59 43q8 7 16 0M103 43q8 7 16 0" />
      <g v-else class="eyes"><rect x="62" y="35" width="10" height="16" rx="5" /><rect x="106" y="35" width="10" height="16" rx="5" /></g>
      <path v-if="mood !== 'asleep'" class="mouth" :d="{ happy: 'M80 57q9 9 18 0', worried: 'M79 61q5-5 10 0t10 0', calm: 'M82 59q7 4 14 0' }[mood]" />
    </g>
    <path v-if="mood === 'worried'" class="sweat" d="M129 32q5 7 0 10-5-3 0-10Z" />
    <template v-if="charge !== undefined"><rect class="track" x="38" y="84" width="102" height="17" rx="6" /><rect class="fill" x="38" y="84" :width="Math.max(6, charge * 1.02)" height="17" rx="6" /></template>
    <template v-else>
      <template v-for="x in [48, 68]" :key="x"><circle class="port" :class="{ on: ac }" :cx="x" cy="94" r="8.5" /><path class="holes" :d="`M${x - 3} 94h.01M${x + 3} 94h.01`" /></template>
      <template v-for="x in [88, 102, 116]" :key="x"><rect v-for="y in [87, 97]" :key="y" class="port" :class="{ on: usb }" :x="x" :y="y" width="10" height="5.5" rx="2.4" /></template>
      <circle class="port" :class="{ on: dc }" cx="140" cy="94" r="7" />
    </template>
    <rect class="led" :class="{ on: lamp }" x="161" y="32" width="5" height="22" rx="2.5" />
  </svg>
</template>

<style scoped>
.st { display: block; overflow: visible; --light: #8be0ff; }
.st.happy { --light: #7ef0ae; }
.st.worried { --light: #ffc861; }
.st.asleep { --light: #7f8ba3; }
.body { fill: #2d3340; }
.side { fill: #3b4252; }
.hand { fill: none; stroke: #3b4252; stroke-width: 7; }
:root[data-theme='dark'] .body { fill: #434a5b; }
:root[data-theme='dark'] .side { fill: #565e72; }
:root[data-theme='dark'] .hand { stroke: #565e72; }
.screen { fill: #0b1120; }
.face path { fill: none; stroke: var(--light); stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; }
.eyes rect { fill: var(--light); transform-box: fill-box; transform-origin: center; animation: blink 5.2s infinite; }
.sweat { fill: #7fd0ff; opacity: 0; animation: sweat 2.4s infinite; }
.port { fill: #161b27; stroke: #566073; stroke-width: 1.2; }
.port.on { fill: #4b3a17; stroke: #ffc247; stroke-width: 2; }
.holes { stroke: #8b95a8; stroke-width: 2.6; stroke-linecap: round; }
.led { fill: #566073; }
.led.on { fill: #fff3c4; }
.beam { opacity: 0.55; }
.track { fill: #161b27; }
.fill { fill: var(--light); }
@keyframes blink { 0%, 94%, 100% { transform: none; } 97% { transform: scaleY(0.08); } }
@keyframes sweat { 0% { opacity: 0; transform: none; } 30% { opacity: 1; } 100% { opacity: 0; transform: translateY(15px); } }
@media (prefers-reduced-motion: reduce) { .st * { animation: none; } .sweat { opacity: 1; } }
</style>
