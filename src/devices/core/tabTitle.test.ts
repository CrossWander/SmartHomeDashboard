import { afterEach, expect, test, vi } from 'vitest'
import { nextTick, ref } from 'vue'
import { status } from '../fossibot/fixtures'
import type { Station } from './station'
import { badgeOf, titleOf, watchTitle } from './tabTitle'

test('connected: the charge and what the battery gains or loses, then the app', () => {
  expect(titleOf(status({ soc: 91.4, inTotal: 0, outTotal: 393 }), true)).toBe('91 % · −393 W · Розумний дім')
  expect(titleOf(status({ soc: 60, inTotal: 700, outTotal: 100 }), true)).toBe('60 % · +600 W · Розумний дім')
})

test('a battery that neither gains nor loses shows only the charge', () => {
  expect(titleOf(status({ soc: 100, inTotal: 150, outTotal: 148 }), true)).toBe('100 % · Розумний дім')
})

test('not connected, or the numbers are old: just the app', () => {
  expect(titleOf(null, false)).toBe('Розумний дім')
  expect(titleOf(status({ soc: 91, outTotal: 393 }), false)).toBe('Розумний дім')
})

test('the app badge is the charge while connected, nothing otherwise', () => {
  expect(badgeOf(status({ soc: 91.6 }), true)).toBe(92)
  expect(badgeOf(status({ soc: 91.6 }), false)).toBeNull()
  expect(badgeOf(null, false)).toBeNull()
})

afterEach(() => vi.unstubAllGlobals())

test('the title follows a station live from the cloud too, and lets go once its data is old', async () => {
  vi.stubGlobal('document', { title: '' })
  vi.stubGlobal('navigator', {})
  const st = { status: ref(status({ soc: 41, outTotal: 420 })), state: ref('idle'), live: ref(true) }
  watchTitle(() => st as unknown as Station)
  expect(document.title).toBe('41 % · −420 W · Розумний дім')
  st.live.value = false
  await nextTick()
  expect(document.title).toBe('Розумний дім')
})
