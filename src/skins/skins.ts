// A skin is data: the blocks it draws its own way and its layouts. What it does not name is the site's own card, in the
// skin's colours. The user's layout is one for every skin: a skin draws, the user places. (Its top bar is in App.vue: the
// bars start edit mode, which needs this file.)
import { computed, type Component } from 'vue'
import { DEFAULTS, layoutOf, layouts, type Placed, type Screen, type Width } from '../blocks/layout'
import { BLOCKS, known } from '../blocks/registry'
import HalcyonAttention from './halcyon/HalcyonAttention.vue'
import HalcyonDevices from './halcyon/HalcyonDevices.vue'
import HalcyonEnergyWeek from './halcyon/HalcyonEnergyWeek.vue'
import HalcyonNow from './halcyon/HalcyonNow.vue'
import HalcyonScheduleCompact from './halcyon/HalcyonScheduleCompact.vue'
import { look, type SkinId } from './look'

/** widths: how narrow the skin's card holds; none — as the site's own. */
export type BlockSkin = { component: Component; widths?: Width[] }
export type Skin = { id: SkinId; title: string; blocks: Partial<Record<string, BlockSkin>>; defaults: Partial<Record<Screen, Placed[]>> }

export const SKINS: Record<SkinId, Skin> = {
  halcyon: {
    id: 'halcyon',
    title: 'Halcyon',
    blocks: {
      now: { component: HalcyonNow, widths: [8, 9, 12] },
      schedule: { component: HalcyonScheduleCompact, widths: [4, 6, 8, 9, 12] },
      devices: { component: HalcyonDevices, widths: [6, 8, 9, 12] },
      energyWeek: { component: HalcyonEnergyWeek, widths: [4, 6, 8, 9, 12] },
      attention: { component: HalcyonAttention, widths: [4, 6, 8, 9, 12] },
    },
    defaults: {
      home: [
        { block: 'now', width: 8 },
        { block: 'schedule', width: 4 },
        { block: 'scenarios', width: 4 },
        { block: 'devices', width: 8 },
        { block: 'battery', width: 4 },
        { block: 'energyWeek', width: 8 },
        { block: 'attention', width: 4 },
      ],
    },
  },
  classic: { id: 'classic', title: 'Класичний', blocks: {}, defaults: {} },
}
export const activeSkin = computed(() => SKINS[look.value.skin])

/** How a skin draws a block of the grid; undefined — no such block. */
export function blockView(skin: Skin, id: string): { component: Component; widths: Width[] } | undefined {
  const widths = known(id)
  if (!widths) return undefined
  const own = skin.blocks[id]
  return { component: own?.component ?? BLOCKS[id].component, widths: own?.widths ?? widths }
}
export const defaultsOf = (skin: Skin, screen: Screen): Placed[] => skin.defaults[screen] ?? DEFAULTS[screen]

/** A screen's blocks: the user's layout, or that of the skin on screen until there is one. */
export const placedOn = (screen: Screen): Placed[] => layoutOf(layouts.value, screen, (id) => !!known(id), defaultsOf(activeSkin.value, screen))
