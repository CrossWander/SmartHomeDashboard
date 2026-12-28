// Every card a screen can be made of. A screen draws a block through here, not by importing the card: a skin
// (skins/skins.ts) swaps the component of a block by its id.
import type { Component } from 'vue'
import AttentionCard from '../components/AttentionCard.vue'
import BatteryDial from '../components/BatteryDial.vue'
import ConnectionInfo from '../components/ConnectionInfo.vue'
import DetailPanelBlock from '../components/DetailPanelBlock.vue'
import DevicesSection from '../components/DevicesSection.vue'
import EnergyBattery from '../components/energy/EnergyBattery.vue'
import EnergyCost from '../components/energy/EnergyCost.vue'
import EnergyLosses from '../components/energy/EnergyLosses.vue'
import EnergyMonths from '../components/energy/EnergyMonths.vue'
import EnergyToday from '../components/energy/EnergyToday.vue'
import EnergyWeek from '../components/energy/EnergyWeek.vue'
import EventsCard from '../components/EventsCard.vue'
import Glossary from '../components/Glossary.vue'
import MetricsTable from '../components/MetricsTable.vue'
import NowCard from '../components/NowCard.vue'
import OutagesCard from '../components/OutagesCard.vue'
import PortsCard from '../components/PortsCard.vue'
import ScenarioTiles from '../components/ScenarioTiles.vue'
import { PICTURES } from '../components/schedule/calm/scenes'
import ScheduleBlock from '../components/schedule/ScheduleBlock.vue'
import { SHOWS, SIZES } from '../components/schedule/shows'
import { scheduleFolded } from '../components/scheduleFolded'
import StationChart from '../components/StationChart.vue'
import StationFlowBlock from '../components/StationFlowBlock.vue'
import StationSettingsCard from '../components/StationSettingsCard.vue'
import type { Station } from '../devices/core/station'
import WallCharge from '../components/wall/WallCharge.vue'
import WallClock from '../components/wall/WallClock.vue'
import WallFlow from '../components/wall/WallFlow.vue'
import WallHeadline from '../components/wall/WallHeadline.vue'
import WallSchedule from '../components/wall/WallSchedule.vue'
import type { Choice, OptionKey, Width } from './layout'
import { tr } from '../i18n/tr'

/** A choice edit mode offers over a block: its values, each with a line on what it is. */
export type BlockOption = { key: OptionKey; title: string; values: { id: string; title: string; about: string }[] }
/**
 * A ready size: columns, rows where there is a picture to take them (else by the content), how much the schedule tells. The
 * rows are more than the content takes (measured at 1280 px), or the picture would not grow.
 */
export type Preset = { w: Width; h?: number; size?: string }
export type BlockDef = {
  id: string
  /** For the catalog and the bars of edit mode. */
  title: string
  /** A line under the title in the catalog: what the block shows. */
  about: string
  component: Component
  /** A block of one station (it gets it through StationScope); false — of all the stations or of none. */
  station: boolean
  /** Shows a reading: with none yet, a station's block says so instead. */
  needsReading?: boolean
  widths: Width[]
  /** What the user can pick of it; choice: what is drawn until they or the skin say otherwise. */
  options?: BlockOption[]
  choice?: Choice
  /** Told when the user picks. */
  picked?: () => void
  /** Its widths where they hang on the choice. */
  widthsAt?: (c: Choice) => Width[]
  /** «Малий», «Середній», «Великий» of a block of the grid. */
  sizes?: Preset[]
  /** Has a picture that takes the height it is given; a skin's own card may say otherwise. */
  grows?: (c: Choice) => boolean
  /** Folded: as tall as it is, whatever height is set. */
  folded?: (c: Choice) => boolean
  /** Where it can be placed; none — everywhere. */
  screens?: ('grid' | 'wall')[]
  /** The props of the card: the page's mode, every station. */
  props?: (c: { mode: 'simple' | 'detail'; stations: Station[] }) => Record<string, unknown>
}

// Every card of the site works on a 320 px phone, but several lay out by the window, not by their box: in a quarter of a
// wide grid they keep the wide layout and their numbers overlap. Those are offered no narrower than they hold (measured
// in Chrome at 1070–1920 px); a narrower width kept from before snaps to the nearest one allowed.
const ANY: Width[] = [3, 4, 6, 8, 9, 12]
const THIRD: Width[] = [4, 6, 8, 9, 12]
const HALF: Width[] = [6, 8, 9, 12]
const WIDE: Width[] = [9, 12]
const sizes = (...w: Width[]): Preset[] => w.map((w) => ({ w }))
const withMode = ({ mode }: { mode: 'simple' | 'detail' }) => ({ mode })

export const BLOCKS: Record<string, BlockDef> = Object.fromEntries(
  (
    [
      { id: 'now', title: tr`Зараз`, about: tr`Чи є світло, сонце, споживання й заряд усіх станцій`, component: NowCard, station: false, widths: HALF, sizes: sizes(8, 12), props: withMode },
      { id: 'attention', title: tr`Потребує уваги`, about: tr`Що зі станціями потребує уваги; коли нічого — не видно`, component: AttentionCard, station: false, widths: ANY, sizes: sizes(4, 6, 12) },
      {
        id: 'schedule', title: tr`Графік відключень`, about: tr`Графік ДТЕК і заряд станцій по годинах`, component: ScheduleBlock, station: false, widths: HALF, props: ({ stations }) => ({ stations, askQueue: true }),
        options: [{ key: 'show', title: tr`Показ`, values: SHOWS }, { key: 'size', title: tr`Вигляд`, values: SIZES }, { key: 'calm', title: tr`Спокійний день`, values: PICTURES }],
        choice: { show: 'rows', size: 'full', calm: 'none' },
        // Folded, as it is until the user unfolds it, it would look the same whatever they pick.
        picked: () => (scheduleFolded.value = false),
        // Only the site's own card needs the room: the others are laid out by their box.
        widthsAt: (c) => (c.show === 'rows' && c.size === 'full' ? HALF : THIRD),
        sizes: [{ w: 4, size: 'compact' }, { w: 8, h: 18, size: 'normal' }, { w: 12, h: 28, size: 'full' }],
        grows: (c) => c.show !== 'list' && c.show !== 'strip',
        folded: (c) => c.size !== 'compact' && scheduleFolded.value,
      },
      { id: 'devices', title: tr`Пристрої`, about: tr`Картки всіх станцій`, component: DevicesSection, station: false, widths: ANY, sizes: sizes(6, 8, 12), props: withMode },
      { id: 'scenarios', title: tr`Сценарії`, about: tr`Головні сповіщення плитками: увімкнути чи вимкнути дотиком`, component: ScenarioTiles, station: false, widths: THIRD, sizes: sizes(4, 6, 12) },
      { id: 'battery', title: tr`Заряд батареї`, about: tr`Заряд шкалою, на скільки вистачить, вхід, вихід і межа`, component: BatteryDial, station: true, needsReading: true, widths: ANY, sizes: [{ w: 3 }, { w: 4, h: 13 }, { w: 6, h: 14 }], grows: () => true },
      { id: 'flow', title: tr`Потоки енергії`, about: tr`Схема потоків енергії станції`, component: StationFlowBlock, station: true, needsReading: true, widths: ANY, sizes: sizes(4, 8, 12) },
      { id: 'ports', title: tr`Виходи`, about: tr`Розетки, USB, 12 V, лампа й сама станція: що увімкнено і скільки бере`, component: PortsCard, station: true, needsReading: true, widths: ANY, sizes: sizes(3, 4, 6) },
      { id: 'outages', title: tr`Відключення`, about: tr`Останні відключення, які бачила станція`, component: OutagesCard, station: true, widths: ANY, sizes: sizes(3, 4, 6) },
      { id: 'glossary', title: tr`Словничок`, about: tr`Що означають слова на сторінці станції`, component: Glossary, station: false, widths: ANY, sizes: sizes(4, 8, 12) },
      { id: 'detailPanel', title: tr`Панель показників`, about: tr`Заряд, вхід, вихід, напруга — плитками`, component: DetailPanelBlock, station: true, needsReading: true, widths: WIDE, sizes: sizes(4, 8, 12) },
      { id: 'stationChart', title: tr`Графік станції`, about: tr`Графік заряду й потужності`, component: StationChart, station: true, widths: ANY, sizes: [{ w: 6 }, { w: 8, h: 16 }, { w: 12, h: 20 }], grows: () => true },
      { id: 'metrics', title: tr`Показники`, about: tr`Таблиця показників станції`, component: MetricsTable, station: true, needsReading: true, widths: HALF, sizes: sizes(6, 8, 12), props: () => ({ compact: true }) },
      { id: 'connection', title: tr`Підключення`, about: tr`Стан Bluetooth-зв’язку зі станцією`, component: ConnectionInfo, station: true, widths: ANY, sizes: sizes(3, 4, 6) },
      { id: 'stationSettings', title: tr`Налаштування станції`, about: tr`Межа заряду, таймери — лише читання`, component: StationSettingsCard, station: true, widths: ANY, sizes: sizes(3, 4, 6) },
      { id: 'events', title: tr`Події`, about: tr`Події станції за добу`, component: EventsCard, station: true, widths: ANY, sizes: sizes(3, 4, 6) },
      { id: 'energyToday', title: tr`Енергія сьогодні`, about: tr`Скільки станція віддала й прийняла сьогодні`, component: EnergyToday, station: true, widths: ANY, sizes: sizes(3, 4, 6) },
      { id: 'energyWeek', title: tr`Енергія за тиждень`, about: tr`Енергія станції по днях тижня`, component: EnergyWeek, station: true, widths: THIRD, sizes: [{ w: 4 }, { w: 8, h: 16 }, { w: 12, h: 18 }] },
      { id: 'energyMonths', title: tr`Енергія по місяцях`, about: tr`Підсумки станції по місяцях`, component: EnergyMonths, station: true, widths: THIRD, sizes: sizes(6, 8, 12) },
      { id: 'energyLosses', title: tr`Втрати за тиждень`, about: tr`Що станція витратила сама на себе`, component: EnergyLosses, station: true, widths: HALF, sizes: sizes(6, 8, 12) },
      { id: 'energyCost', title: tr`Вартість зарядки`, about: tr`Ціна зарядки від мережі, тариф і зони`, component: EnergyCost, station: true, widths: ANY, sizes: sizes(3, 4, 6) },
      { id: 'energyBattery', title: tr`Батарея`, about: tr`Цикли й ємність батареї станції`, component: EnergyBattery, station: true, widths: HALF, sizes: sizes(6, 8, 12) },
      // The wall's own: their text grows with the block, so they are only for the wall.
      { id: 'wallClock', title: tr`Годинник`, about: tr`Час і дата великими цифрами`, component: WallClock, station: false, widths: ANY, screens: ['wall'] },
      { id: 'wallHeadline', title: tr`Заголовок`, about: tr`Є світло чи ні — одним рядком`, component: WallHeadline, station: false, widths: ANY, screens: ['wall'] },
      { id: 'wallCharge', title: tr`Заряд і час`, about: tr`Заряд кожної станції і на скільки його вистачить`, component: WallCharge, station: false, widths: ANY, screens: ['wall'] },
      { id: 'wallFlow', title: tr`Потоки`, about: tr`Скільки станції віддають і отримують, коли світло за графіком`, component: WallFlow, station: false, widths: ANY, screens: ['wall'] },
      { id: 'wallSchedule', title: tr`Світло по годинах`, about: tr`Доба стовпчиками: заряд, відключення і найближча проблема`, component: WallSchedule, station: false, widths: ANY, screens: ['wall'] },
    ] satisfies BlockDef[]
  ).map((b) => [b.id, b]),
)

/** The widths of a block a grid can show; a wall's own block — none: the grid does not draw it. */
export function known(id: string): Width[] | undefined {
  const b = Object.hasOwn(BLOCKS, id) ? BLOCKS[id] : undefined // a block of a later version is no block
  return b && (b.screens ?? ['grid']).includes('grid') ? b.widths : undefined
}
