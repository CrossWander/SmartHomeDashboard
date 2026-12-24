import { expect, test } from 'vitest'
import { defineComponent, h } from 'vue'
import { DEFAULTS } from '../blocks/layout'
import { BLOCKS } from '../blocks/registry'
import { SKINS, blockView, defaultsOf, type Skin } from './skins'

const Fake = defineComponent({ render: () => h('p', 'fake') })
const skin: Skin = { ...SKINS.classic, id: 'halcyon', blocks: { now: { component: Fake, widths: [8, 12] }, attention: { component: Fake } }, defaults: { home: [{ block: 'now', width: 8 }] } }

test('a block the skin draws comes with the skin’s widths, or its own when the skin names none', () => {
  expect(blockView(skin, 'now')).toEqual({ component: Fake, widths: [8, 12] })
  expect(blockView(skin, 'attention')).toEqual({ component: Fake, widths: BLOCKS.attention.widths })
})
test('a block the skin does not draw is its own card at its own widths', () =>
  expect(blockView(skin, 'devices')).toEqual({ component: BLOCKS.devices.component, widths: BLOCKS.devices.widths }))
test('an unknown or wall-only block is no block in any skin', () => {
  expect(blockView(skin, 'weather')).toBeUndefined()
  expect(blockView(skin, 'constructor')).toBeUndefined()
  expect(blockView({ ...skin, blocks: { wallClock: { component: Fake } } }, 'wallClock')).toBeUndefined()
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
