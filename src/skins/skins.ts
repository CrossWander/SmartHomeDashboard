// A skin is data: the blocks it draws its own way and its layouts. What it does not name is the site's own card, in the
// skin's colours. The user's layout is one for every skin: a skin draws, the user places. (Its top bar is in App.vue: the
// bars start edit mode, which needs this file.)
import { computed, type Component } from 'vue'
import { DEFAULTS, layoutOf, layouts, type Choice, type Placed, type Screen, type Width } from '../blocks/layout'
import { BLOCKS, known, type Preset } from '../blocks/registry'
import HalcyonAttention from './halcyon/HalcyonAttention.vue'
import HalcyonDevices from './halcyon/HalcyonDevices.vue'
import HalcyonEnergyWeek from './halcyon/HalcyonEnergyWeek.vue'
import HalcyonNow from './halcyon/HalcyonNow.vue'
import HalcyonOutages from './halcyon/HalcyonOutages.vue'
import HalcyonWallCharge from './halcyon/HalcyonWallCharge.vue'
import HalcyonWallFlow from './halcyon/HalcyonWallFlow.vue'
import HalcyonWallHead from './halcyon/HalcyonWallHead.vue'
import { look, type SkinId } from './look'
import { tr } from '../i18n/tr'

/**
 * component: the skin's own card; widths: how narrow it holds; none — as the site's own. choice: how the skin shows a
 * block that can be shown in several ways, until the user picks. grows: its own card has a picture to take the height.
 */
export type BlockSkin = { component?: Component; widths?: Width[]; choice?: Choice; grows?: boolean }
export type Skin = {
  id: SkinId
  title: string
  blocks: Partial<Record<string, BlockSkin>>
  defaults: Partial<Record<Screen, Placed[]>>
  /** What stands on the wall until the user lays it out, in this order; where, the styles of the skin say. */
  wall: string[]
}
const WALL = ['wallClock', 'wallHeadline', 'wallCharge', 'wallFlow']

export const SKINS: Record<SkinId, Skin> = {
  halcyon: {
    id: 'halcyon',
    title: 'Halcyon',
    blocks: {
      now: { component: HalcyonNow, widths: [8, 9, 12] },
      schedule: { choice: { show: 'bars', size: 'compact', calm: 'house' } },
      devices: { component: HalcyonDevices, widths: [6, 8, 9, 12] },
      energyWeek: { component: HalcyonEnergyWeek, widths: [4, 6, 8, 9, 12], grows: true },
      attention: { component: HalcyonAttention, widths: [4, 6, 8, 9, 12] },
      outages: { component: HalcyonOutages },
      detailPanel: { choice: { show: 'tiles' }, widths: [4, 6, 8, 9, 12] },
      stationChart: { choice: { show: 'marked' } },
      events: { choice: { show: 'dots' } },
      wallHeadline: { component: HalcyonWallHead },
      wallCharge: { component: HalcyonWallCharge },
      wallFlow: { component: HalcyonWallFlow },
    },
    wall: [...WALL, 'wallSchedule'],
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
      station: [
        { block: 'flow', width: 8 },
        { block: 'schedule', width: 4 },
        { block: 'outages', width: 4 },
        { block: 'glossary', width: 12 },
      ],
      stationDetail: [
        { block: 'flow', width: 8 },
        { block: 'schedule', width: 4 },
        { block: 'outages', width: 4 },
        { block: 'detailPanel', width: 12 },
        { block: 'stationChart', width: 8 },
        { block: 'ports', width: 4 },
        { block: 'events', width: 4 },
        { block: 'connection', width: 4 },
        { block: 'stationSettings', width: 4 },
      ],
    },
  },
  classic: { id: 'classic', title: tr`Класичний`, blocks: {}, defaults: {}, wall: WALL },
}
export const activeSkin = computed(() => SKINS[look.value.skin])

/**
 * How a skin draws a block of the grid; undefined — no such block. picked: what the layout keeps of the user's choice; a
 * value this version does not know (of a later one) is as none.
 */
export function blockView(skin: Skin, id: string, picked: Choice = {}): { component: Component; widths: Width[]; choice: Choice } | undefined {
  const widths = known(id)
  if (!widths) return undefined
  const def = BLOCKS[id]
  const own = skin.blocks[id]
  const choice: Choice = { ...def.choice, ...own?.choice }
  for (const o of def.options ?? []) if (o.values.some((v) => v.id === picked[o.key])) choice[o.key] = picked[o.key]
  return { component: own?.component ?? def.component, widths: def.widthsAt?.(choice) ?? own?.widths ?? widths, choice }
}
const TITLES = [tr`Малий`, tr`Середній`, tr`Великий`]
/** The ready sizes of a block of the grid: those its card holds in this skin, as tall as its content where nothing grows. */
export function presets(skin: Skin, id: string, picked: Choice): (Preset & { title: string })[] {
  const def = BLOCKS[id]
  return (def.sizes ?? []).flatMap(({ w, h, size }, i) => {
    const view = blockView(skin, id, { ...picked, ...(size && { size }) })
    if (!view || w < Math.min(...view.widths)) return []
    const grows = skin.blocks[id]?.grows ?? def.grows?.(view.choice)
    return [{ title: TITLES[i], w, ...(h && grows && { h }), ...(size && { size }) }]
  })
}
/**
 * How a skin draws a block on the wall; undefined — no such block there. The wall has nowhere to pick a choice, so what the
 * skin would make smaller stays in full, and as its hours: nothing is left out for good.
 */
export function wallView(skin: Skin, id: string): { component: Component; choice: Choice } | undefined {
  const def = Object.hasOwn(BLOCKS, id) ? BLOCKS[id] : undefined
  if (!def || !(def.screens ?? ['wall']).includes('wall')) return undefined
  const own = skin.blocks[id]
  return { component: own?.component ?? def.component, choice: { ...def.choice, ...own?.choice, ...(def.choice?.size && { size: def.choice.size }), ...(def.choice?.calm && { calm: def.choice.calm }) } }
}
export const defaultsOf = (skin: Skin, screen: Screen): Placed[] => skin.defaults[screen] ?? DEFAULTS[screen]

/** A screen's blocks: the user's layout, or that of the skin on screen until there is one. */
export const placedOn = (screen: Screen): Placed[] => layoutOf(layouts.value, screen, (id) => !!known(id), defaultsOf(activeSkin.value, screen))
