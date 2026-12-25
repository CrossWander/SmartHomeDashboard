import { expect, test } from 'vitest'
import { defineComponent, h } from 'vue'
import { DEFAULTS, type Choice } from '../blocks/layout'
import { BLOCKS } from '../blocks/registry'
import type { SkinId } from './look'
import { SKINS, blockView, defaultsOf, type Skin } from './skins'

const Fake = defineComponent({ render: () => h('p', 'fake') })
const skin: Skin = { ...SKINS.classic, id: 'halcyon', blocks: { now: { component: Fake, widths: [8, 12] }, attention: { component: Fake } }, defaults: { home: [{ block: 'now', width: 8 }] } }

test('a block the skin draws comes with the skin’s widths, or its own when the skin names none', () => {
  expect(blockView(skin, 'now')).toEqual({ component: Fake, widths: [8, 12], choice: {} })
  expect(blockView(skin, 'attention')).toEqual({ component: Fake, widths: BLOCKS.attention.widths, choice: {} })
})
test('a block the skin does not draw is its own card at its own widths', () =>
  expect(blockView(skin, 'devices')).toEqual({ component: BLOCKS.devices.component, widths: BLOCKS.devices.widths, choice: {} }))
test('an unknown or wall-only block is no block in any skin', () => {
  expect(blockView(skin, 'weather')).toBeUndefined()
  expect(blockView(skin, 'constructor')).toBeUndefined()
  expect(blockView({ ...skin, blocks: { wallClock: { component: Fake } } }, 'wallClock')).toBeUndefined()
})
const schedule = (skin: SkinId, c?: Choice) => blockView(SKINS[skin], 'schedule', c)!
test('the schedule is drawn the skin’s way until the user picks; a choice of a later version is no choice', () => {
  expect(schedule('classic').choice).toEqual({ show: 'rows', size: 'full' })
  expect(schedule('halcyon').choice).toEqual({ show: 'bars', size: 'compact' })
  expect(schedule('classic', { show: 'bars' }).choice).toEqual({ show: 'bars', size: 'full' })
  expect(schedule('halcyon', { show: 'heatmap', size: 'constructor' }).choice).toEqual({ show: 'bars', size: 'compact' })
})
test('only today’s card needs half a page', () => {
  expect(schedule('classic').widths).toEqual([6, 8, 9, 12])
  expect(schedule('halcyon', { show: 'rows', size: 'full' }).widths).toEqual([6, 8, 9, 12])
  expect(schedule('classic', { size: 'compact', show: 'bars' }).widths).toEqual([4, 6, 8, 9, 12])
})
test('a screen the skin has no layout for gets the site’s', () => {
  expect(defaultsOf(skin, 'home')).toEqual([{ block: 'now', width: 8 }])
  expect(defaultsOf(skin, 'station')).toEqual(DEFAULTS.station)
})
test('every skin’s own blocks and layouts name blocks there are, at widths they allow', () => {
  for (const s of Object.values(SKINS)) {
    for (const id of Object.keys(s.blocks)) expect(blockView(s, id), id).toBeDefined()
    for (const p of Object.values(s.defaults).flat()) expect(blockView(s, p.block)?.widths, p.block).toContain(p.width)
  }
})
