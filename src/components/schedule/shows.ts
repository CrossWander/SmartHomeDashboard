// The ways the schedule can be shown and how large: what edit mode offers. A new show is a picture taking ShowProps and a
// line here; the frame around it is ScheduleView's.
import type { Component } from 'vue'
import ShowBars from './ShowBars.vue'
import ShowDial from './ShowDial.vue'
import ShowLine from './ShowLine.vue'
import ShowList from './ShowList.vue'
import ShowRows from './ShowRows.vue'
import ShowStrip from './ShowStrip.vue'
import type { LegendKey, Size } from './types'
import { tr } from '../../i18n/tr'

/** legend: what the picture draws, for full's legend; none: nothing to name. ownState, ownNeeds: it says the state (compact), what each outage needs, itself. */
export type Show = { id: string; title: string; about: string; picture: Component; legend: LegendKey[]; ownState?: boolean; ownNeeds?: boolean }

export const SHOWS: Show[] = [
  { id: 'bars', title: tr`Стовпчики`, about: tr`година — стовпчик, висота — заряд`, picture: ShowBars, legend: ['on', 'off', 'fore', 'none', 'limit'] },
  { id: 'rows', title: tr`Як зараз`, about: tr`рядки «Світло», «Факт», «Заряд» по годинах`, picture: ShowRows, legend: [] },
  { id: 'dial', title: tr`Циферблат`, about: tr`доба по колу, стрілка — зараз`, picture: ShowDial, legend: ['on', 'off'], ownState: true, ownNeeds: true },
  { id: 'line', title: tr`Лінія заряду`, about: tr`заряд лінією, прогноз пунктиром`, picture: ShowLine, legend: ['charge', 'foreLine', 'band', 'limit'] },
  { id: 'list', title: tr`Список`, about: tr`відрізки світла й відключень підряд`, picture: ShowList, legend: [], ownState: true, ownNeeds: true },
  { id: 'strip', title: tr`Смуга`, about: tr`лише світло по годинах, найменше місця`, picture: ShowStrip, legend: ['on', 'off'] },
]

export const SIZES: { id: Size; title: string; about: string }[] = [
  { id: 'compact', title: tr`Компактно`, about: tr`стан, малюнок без підписів, найближча проблема` },
  { id: 'normal', title: tr`Звичайно`, about: tr`малюнок з відсотками, картки відключень` },
  { id: 'full', title: tr`Повністю`, about: tr`ще факт за день, легенда, завтра` },
]
