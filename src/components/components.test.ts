import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { createSSRApp, h, nextTick, ref, type Component } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { decodeSettings, decodeStatus, type Status } from '../devices/fossibot/protocol'
import { regsFrom, status } from '../devices/fossibot/fixtures'
import { rememberReturn } from '../devices/core/runway'
import { ownSamples } from '../devices/core/ownDraw'
import { useSchedule } from '../devices/core/schedule'
import type { Station } from '../devices/core/station'
import { useStation, useStations } from '../devices/core/stations'
import ChargeCard from './ChargeCard.vue'
import EnergyView from './EnergyView.vue'
import ConnectionBar from './ConnectionBar.vue'
import DetailPanel from './DetailPanel.vue'
import DevicePage from './DevicePage.vue'
import DeviceHeader from './DeviceHeader.vue'
import HomeView from './HomeView.vue'
import DevicesSection from './DevicesSection.vue'
import EnergyFlowCard from './EnergyFlowCard.vue'
import { metricGroups } from './MetricsTable.vue'
import { useDrawLines } from './useDrawLines'
import { flowView } from './flowView'
import { SETTINGS_NAMES, STATUS_NAMES } from './RawRegisters.vue'
import { scheduleFolded } from './scheduleFolded'
import FlowCard from './FlowCard.vue'
import HistoryView, { historyRange } from './HistoryView.vue'
import LineChart from './LineChart.vue'
import { detailTiles } from './detailTiles'
import { outageLine, outageParts } from './OutagesCard.vue'
import RunwayCard from './RunwayCard.vue'
import ScheduleCard from './ScheduleCard.vue'
import ScenarioList from './ScenarioList.vue'
import ScenarioTiles from './ScenarioTiles.vue'
import BatteryDial from './BatteryDial.vue'
import PortsCard from './PortsCard.vue'
import Glossary from './Glossary.vue'
import { permission, useScenarios } from '../devices/core/scenarios'
import SettingsView from './SettingsView.vue'
import SiteSettingsView from './SiteSettingsView.vue'
import TelegramCard from './TelegramCard.vue'
import AccountButton from './AccountButton.vue'
import HomeBar from './HomeBar.vue'
import StationCheck from './StationCheck.vue'
import { cloud } from '../devices/core/cloud/cloud'
import DiagnosticsView from './DiagnosticsView.vue'
import { persisted } from '../devices/core/persist'
import { telegram } from '../devices/core/telegram'
import StationAbout from './StationAbout.vue'
import StationSettingsList from './StationSettingsList.vue'
import StationView from './StationView.vue'
import WallView from './WallView.vue'
import ConnectionInfo from './ConnectionInfo.vue'
import StationScope from '../blocks/StationScope.vue'
import { layouts, remove, type Placed } from '../blocks/layout'
import { wallLayout } from '../blocks/wall'
import { BLOCKS } from '../blocks/registry'
import BlockMenu from '../blocks/BlockMenu.vue'
import Gallery from '../blocks/Gallery.vue'
import { change, draft, editing, resetEditing, startEditing, stopEditing } from '../blocks/editing'
import HalcyonBar from '../skins/halcyon/HalcyonBar.vue'
import HalcyonAttention from '../skins/halcyon/HalcyonAttention.vue'
import HalcyonDevices from '../skins/halcyon/HalcyonDevices.vue'
import HalcyonEnergyWeek from '../skins/halcyon/HalcyonEnergyWeek.vue'
import HalcyonNow from '../skins/halcyon/HalcyonNow.vue'
import ScheduleBlock from './schedule/ScheduleBlock.vue'
import ShowDial from './schedule/ShowDial.vue'
import ShowList from './schedule/ShowList.vue'
import { SHOWS, SIZES } from './schedule/shows'
import { compactStatus } from './scheduleCompact'
import { houseForecast } from '../devices/core/hourly'
import LookPanel from '../skins/LookPanel.vue'
import { DEFAULT_LOOK, look, type Look } from '../skins/look'
import { SKINS, blockView } from '../skins/skins'
import EnergyToday from './energy/EnergyToday.vue'
import EnergyWeek from './energy/EnergyWeek.vue'
import EnergyLosses from './energy/EnergyLosses.vue'
import EnergyCost from './energy/EnergyCost.vue'
import EnergyBattery from './energy/EnergyBattery.vue'
import EnergyMonths from './energy/EnergyMonths.vue'

const render = (c: Component, props: Record<string, unknown>) => renderToString(createSSRApp({ render: () => h(c, props) }))
const text = (html: string) => html.replace(/<!--.*?-->/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
const settings = decodeSettings(regsFrom({ 13: 5, 66: 100, 67: 1000 })) // 1100 W, limits 10 % and 100 %

// The schedule time lives in localStorage, which Node has not got; tests that need one stub it again.
beforeEach(() => vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} }))
// The site's own cards, as «Класичний» draws them; the tests of Halcyon ask for it.
const CLASSIC: Look = { ...DEFAULT_LOOK, skin: 'classic' }
beforeEach(() => void (look.value = CLASSIC))
afterEach(() => vi.unstubAllGlobals())

describe('FlowCard', () => {
  test('«Текст» says what the battery really gives, and that the sockets cost more than they give, as the drawing does', async () => {
    const s = status({ soc: 80.5, outTotal: 42, acOutW: 42, minutesLeft: 1016, outputs: { usb: false, dc: false, ac: true, light: false } })
    const instant = { fromBatteryW: 97, outW: 42, lossW: 55 }
    const t = text(await render(FlowCard, { status: s, instant, draw: { fromBatteryW: 98, outW: 50, lossW: 48 } }))
    expect(t).toMatch(/З батареї йде ~97 W: USB 0 W, розетки 42 W, сама станція ~55 W \(за 30 хв у середньому ~48 W\)/)
    expect(t).toMatch(/Розетки віддають ~42 W, а станція сама бере ~55 W/)
    expect(text(await render(FlowCard, { status: s, instant, stale: true }))).not.toMatch(/З батареї йде|Розетки віддають/)
  })

  test('grid on and battery full: the appliances run from the grid, nothing is charging', async () => {
    const s = status({ soc: 100, gridHz: 50, acIn: 160, inTotal: 160, outTotal: 150 })
    const t = text(await render(FlowCard, { status: s, settings }))
    expect(t).toMatch(/Мережа є — батарея повна, прилади живляться від мережі/)
    expect(t).not.toMatch(/Заряджання 160 W/)
  })

  test('at 100 % still taking power: the BMS evens out the cells, not «не потрібне»', async () => {
    const s = status({ soc: 100, gridHz: 50, acIn: 112, inTotal: 112, outTotal: 0, minutesToFull: 1, balancing: true })
    const t = text(await render(FlowCard, { status: s, settings }))
    expect(t).toMatch(/Заряджання 112 W Батарея повна — BMS вирівнює комірки, ще ~1 хв/)
    expect(t).not.toMatch(/не потрібне/)
  })

  test('charging time is the station’s own estimate when it gives one', async () => {
    const s = status({ soc: 99, gridHz: 50, acIn: 152, inTotal: 152, outTotal: 150, minutesToFull: 6 })
    expect(text(await render(FlowCard, { status: s, settings }))).toMatch(/до 100 % приблизно за 6 хв/)
  })

  test('grid on at a charge limit below 100 %: charged to the limit, not "повна"', async () => {
    const at80 = decodeSettings(regsFrom({ 13: 5, 66: 100, 67: 800 }))
    const t = text(await render(FlowCard, { status: status({ soc: 80, gridHz: 50, acIn: 160, inTotal: 160, outTotal: 150 }), settings: at80 }))
    expect(t).toMatch(/Мережа є — батарея заряджена до межі 80 %/)
    expect(t).not.toMatch(/повна/)
  })

  test('grid on but all the input goes straight out: no input watts under «не заряджається»', async () => {
    const s = status({ soc: 50, gridHz: 50, acIn: 160, inTotal: 160, outTotal: 160 })
    for (const st of [settings, null]) {
      const t = text(await render(FlowCard, { status: s, settings: st }))
      expect(t).toMatch(/Заряджання немає Мережа є, але батарея не заряджається/)
      expect(t).not.toMatch(/Заряджання 160 W/)
    }
  })

  test('charging without an estimate yet does not say "не заряджається" under the input power', async () => {
    const s = status({ soc: 41, gridHz: 50, acIn: 1100, inTotal: 1100, outTotal: 150 })
    expect(text(await render(FlowCard, { status: s, settings: null }))).not.toMatch(/не заряджається/)
  })

  test('no grid: one sentence as in the mockup, no rows of zeros', async () => {
    const t = text(await render(FlowCard, { status: status({ soc: 41, outTotal: 420 }), settings }))
    expect(t).toMatch(/Мережі немає, сонячну панель не підключено\. Коли світло з’явиться, станція заряджатиметься до 1100 W/)
    expect(t).not.toMatch(/Від мережі|Сонце \/ авто/)
  })
})

describe('RunwayCard', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  test('time left as in the mockup: "ще 1 год 31 хв, якщо споживання не зміниться"', async () => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} })
    const s = status({ soc: 41, outTotal: 420, minutesLeft: 91 })
    expect(text(await render(RunwayCard, { status: s, stale: false, asOf: null }))).toMatch(/ще 1 год 31 хв, якщо споживання не зміниться/)
  })

  test('with the schedule time it says, in the amber panel, by how much it falls short and the load that would make it', async () => {
    const now = new Date(2026, 10, 30, 12, 30).getTime()
    vi.useFakeTimers({ now })
    vi.stubGlobal('localStorage', { getItem: () => rememberReturn('16:00', now), setItem: () => {} })
    const s = status({ soc: 41, outTotal: 420, minutesLeft: 170 })
    const html = await render(RunwayCard, { status: s, stale: false, asOf: null })
    expect(html).toMatch(/class="(short panel|panel short)"/)
    expect(text(html)).toMatch(/Світло за графіком ~16:00 — станції не вистачить приблизно 40 хв/)
    expect(text(html)).toMatch(/навантаження має бути до 340 W \(зараз 420 W\)/)
    // The load jumps, the time left does not: neither does the advice.
    const jumped = await render(RunwayCard, { status: { ...s, outTotal: 380, outSmoothed: 420 }, stale: false, asOf: null })
    expect(text(jumped)).toMatch(/навантаження має бути до 340 W \(зараз 380 W\)/)
  })

  const at1230 = new Date(2026, 10, 30, 12, 30).getTime()
  const withReturn = (hhmm: string) => {
    vi.useFakeTimers({ now: at1230 })
    vi.stubGlobal('localStorage', { getItem: () => (hhmm ? rememberReturn(hhmm, at1230) : null), setItem: () => {} })
  }

  test('a schedule time earlier than now means tomorrow, and the panel says so', async () => {
    withReturn('09:00')
    const html = await render(RunwayCard, { status: status({ soc: 41, outTotal: 420, minutesLeft: 170 }), stale: false, asOf: null })
    expect(text(html)).toMatch(/Світло за графіком ~завтра 09:00/)
  })

  test('when even no load would not last, it says that instead of "до 0 W"', async () => {
    withReturn('09:00')
    const html = await render(RunwayCard, { status: status({ soc: 15, outTotal: 420, minutesLeft: 15 }), stale: false, asOf: null })
    expect(text(html)).toMatch(/навіть без навантаження/)
    expect(text(html)).not.toMatch(/до 0 W/)
  })

  test('grid on: no "Коли дадуть світло?", and the line says the appliances run from the grid', async () => {
    withReturn('')
    const s = status({ soc: 100, gridHz: 50, acIn: 160, inTotal: 160, outTotal: 150 })
    const t = text(await render(RunwayCard, { status: s, stale: false, asOf: null }))
    expect(t).not.toMatch(/Коли дадуть світло/)
    expect(t).toMatch(/Мережа є — прилади живляться від мережі/)
  })

  test('"післязавтра" is a word of its own above the time, never split', async () => {
    withReturn('')
    const html = await render(RunwayCard, { status: status({ soc: 90, outTotal: 50, minutesLeft: 2400 }), stale: false, asOf: null })
    expect(html).toMatch(/<span class="day"[^>]*>післязавтра<\/span>04:30/)
  })

  test('charging to a limit below 100 % names the limit', async () => {
    withReturn('')
    const s = status({ soc: 60, inTotal: 1100, outTotal: 150, minutesToFull: 15 })
    expect(text(await render(RunwayCard, { status: s, stale: false, asOf: null, limit: 80 }))).toMatch(/Заряджається — дійде до 80 % \d\d:\d\d/)
  })
})

describe('ChargeCard', () => {
  test('decimal comma, low charge said in words, no empty rows for absent extra batteries', async () => {
    const html = await render(ChargeCard, { status: status({ soc: 15.5, extra: [null, null] }), settings })
    expect(text(html)).toMatch(/15,5 %/)
    expect(html).toMatch(/aria-label="Заряд 15,5 %, низький"/)
    expect(html).not.toMatch(/<div><\/div>/)
  })

  test('the bar turns amber when the charge will not last until the scheduled power return', async () => {
    const now = new Date(2026, 10, 30, 12, 30).getTime()
    vi.useFakeTimers({ now })
    vi.stubGlobal('localStorage', { getItem: () => rememberReturn('16:00', now), setItem: () => {} })
    const html = await render(ChargeCard, { status: status({ soc: 41, outTotal: 420, minutesLeft: 170 }), settings })
    vi.unstubAllGlobals()
    vi.useRealTimers()
    expect(html).toMatch(/class="(fill warn|warn fill)"/)
  })

  test('without a link the scheduled return is not judged on old numbers, as the runway panel does', async () => {
    const now = new Date(2026, 10, 30, 12, 30).getTime()
    vi.useFakeTimers({ now })
    vi.stubGlobal('localStorage', { getItem: () => rememberReturn('16:00', now), setItem: () => {} })
    const html = await render(ChargeCard, { status: status({ soc: 41, outTotal: 420, minutesLeft: 170 }), settings, stale: true })
    vi.unstubAllGlobals()
    vi.useRealTimers()
    expect(html).not.toMatch(/fill warn|warn fill/)
  })
})

describe('LineChart', () => {
  const H = 3600_000
  const to = new Date(2026, 10, 30, 12, 0).getTime()
  const base = { label: 'Заряд, %', unit: '%', series: [{ name: 'Заряд', color: '#338ced', value: (p: { soc: number }) => p.soc }], yMax: 100, hover: null }

  test('outage periods are drawn as flat grey bands behind the lines, as in the mockup', async () => {
    const points = [{ t: to - 2 * H, soc: 60, inW: 0, outW: 0 }, { t: to - H, soc: 50, inW: 0, outW: 0 }]
    const bands = [{ from: to - 5 * H, to: to - 4 * H }, { from: to - 2 * H, to }]
    const html = await render(LineChart, { ...base, points, from: to - 6 * H, to, bands })
    expect(html.match(/class="band"/g)).toHaveLength(2)
    expect(html.match(/fill="#1C2027"/g)).toHaveLength(2)
  })

  test('an area series is filled down to zero, a dot marks the latest value of a dotted series', async () => {
    const points = [{ t: to - 2 * H, soc: 60, inW: 500, outW: 0 }, { t: to - H, soc: 50, inW: 400, outW: 0 }]
    const series = [
      { name: 'вхід', color: '#2C4A75', value: (p: { inW: number }) => p.inW, area: true },
      { name: 'заряд', color: '#ECEEF1', value: (p: { soc: number }) => p.soc, dot: true },
    ]
    const html = await render(LineChart, { ...base, series, yMax: 500, points, from: to - 3 * H, to })
    expect(html).toMatch(/class="area"/)
    expect(html.match(/class="dot-last"/g)).toHaveLength(1)
  })

  test('a screen reader hears what is drawn: each line from its lowest to its highest value, and its last one', async () => {
    const points = [{ t: to - 3 * H, soc: 80.5, inW: 0, outW: 150 }, { t: to - 2 * H, soc: 41, inW: 1100, outW: 0 }, { t: to - H, soc: 60, inW: 300, outW: 42 }]
    const series = [
      { name: 'Отримує', color: '#2C4A75', value: (p: { inW: number }) => p.inW, area: true },
      { name: 'Віддає', color: '#F2B84B', value: (p: { outW: number }) => p.outW },
    ]
    const charge = await render(LineChart, { ...base, points, from: to - 24 * H, to })
    const power = await render(LineChart, { ...base, label: 'Потужність, W', unit: 'W', series, yMax: 1100, points, from: to - 24 * H, to })
    expect(charge).toMatch(/<svg[^>]*role="img"[^>]*aria-label="Заряд, % за 24 год: Заряд від 41 до 80,5 %, останнє значення 60 %"/)
    expect(power).toMatch(/aria-label="Потужність, W за 24 год: Отримує від 0 до 1100 W, останнє значення 300 W; Віддає від 0 до 150 W, останнє значення 42 W"/)
  })

  test('a week is labelled by weekday and date, not by hours', async () => {
    const points = [{ t: to - H, soc: 50, inW: 0, outW: 0 }]
    const t = text(await render(LineChart, { ...base, points, from: to - 6 * 24 * H, to }))
    expect(t).toMatch(/ср 25/)
    expect(t).toMatch(/пн 30/)
    expect(t).not.toMatch(/\d\d:00/)
  })

  test('a time label too close to the right edge to fit is left out', async () => {
    const points = [{ t: to - H, soc: 50, inW: 0, outW: 0 }]
    const t = text(await render(LineChart, { ...base, points, from: to - 6 * H + 60_000, to: to + 60_000 }))
    expect(t).toMatch(/10:00/)
    expect(t).not.toMatch(/12:00/)
  })

  test('a lone point of an area series is drawn as a thin bar, not a zero-width path', async () => {
    const points = [{ t: to - 2 * H, soc: 50, inW: 900, outW: 0 }]
    const series = [{ name: 'вхід', color: '#2C4A75', value: (p: { inW: number }) => p.inW, area: true }]
    const html = await render(LineChart, { ...base, series, yMax: 1000, points, from: to - 6 * H, to })
    const d = html.match(/<path[^>]*class="area"[^>]*>/)![0].match(/ d="([^"]*)"/)![1]
    const xs = [...d.matchAll(/[ML]([\d.]+),/g)].map((m) => m[1])
    expect(new Set(xs).size).toBeGreaterThan(1)
  })

  // The station was off for hours: 95 % before, 94 % four hours later (0.25 % an hour).
  const gapped = [
    { t: to - 5 * H, soc: 95, inW: 0, outW: 50 },
    { t: to - 5 * H + 60_000, soc: 95, inW: 0, outW: 50 },
    { t: to - H, soc: 94, inW: 0, outW: 50 },
  ]

  test('across a gap the charge goes on as a dashed line; the other chart says there what the charge tells', async () => {
    const charge = await render(LineChart, { ...base, points: gapped, from: to - 6 * H, to, bridge: true })
    expect(charge.match(/class="bridge"/g)).toHaveLength(1)
    const power = text(await render(LineChart, { ...base, points: gapped, from: to - 6 * H, to, gapNotes: true }))
    expect(power).toMatch(/станція була вимкнена або без навантаження/)
  })

  test('without asking, a chart draws nothing across a gap', async () => {
    const html = await render(LineChart, { ...base, points: gapped, from: to - 6 * H, to })
    expect(html).not.toMatch(/class="bridge"/)
    expect(text(html)).not.toMatch(/вимкнена/)
  })

  test('a gap that began before the window (6 h of a night off) still gets its dashed line from the left edge, and its note', async () => {
    const before = { t: to - 20 * H, soc: 95, inW: 0, outW: 50 } // the last reading, yesterday evening
    const points = [{ t: to - H, soc: 94, inW: 0, outW: 45 }, { t: to - H + 60_000, soc: 94, inW: 0, outW: 45 }]
    const charge = await render(LineChart, { ...base, points, before, from: to - 6 * H, to, bridge: true })
    const d = charge.match(/<path[^>]*class="bridge"[^>]*>/)![0].match(/ d="M([\d.]+),/)![1]
    expect(Number(d)).toBe(40) // the plot's left edge, not off the chart
    const power = text(await render(LineChart, { ...base, points, before, from: to - 6 * H, to, gapNotes: true }))
    expect(power).toMatch(/станція була вимкнена або без навантаження/)
  })

  describe('marked', () => {
    // An hour of a chart 600 px wide: the plot is from 40 to 590 px.
    const M = 60_000
    const from = to - H
    const minutes = (...spans: [number, number][]) => spans.flatMap(([a, b]) => Array.from({ length: b - a + 1 }, (_, i) => ({ t: from + (a + i) * M, soc: 50, inW: 0, outW: 50 })))
    const chart = (points: object[], o: object = {}) => render(LineChart, { ...base, points, from, to, marks: true, ...o })
    /** Each hatched stretch: from and to, px. */
    const hatched = (html: string) =>
      [...html.matchAll(/<rect class="gap"[^>]*>/g)].map(([r]) => {
        const n = (k: string) => Number(r.match(new RegExp(` ${k}="([\\d.]+)"`))![1])
        return [Math.round(n('x')), Math.round(n('x') + n('width'))]
      })

    test('every gap is hatched, also from the last minute recorded to now', async () => {
      expect(hatched(await chart(minutes([0, 10], [30, 40])))).toEqual([[132, 315], [407, 590]])
      expect(hatched(await chart(minutes([0, 10], [30, 40]), { marks: false }))).toEqual([])
    })
    test('also what the window has before the first minute ever recorded, and a gap that began before it', async () => {
      expect(hatched(await chart(minutes([30, 59])))).toEqual([[40, 315]])
      expect(hatched(await chart(minutes([30, 59]), { before: { t: from - 5 * H, soc: 60, inW: 0, outW: 0 } }))).toEqual([[40, 315]])
      expect(hatched(await chart(minutes([1, 59]), { before: { t: from, soc: 50, inW: 0, outW: 0 } }))).toEqual([])
    })
    test('a station on line has no hatch at the end: its last minute is written only when the next one begins', async () => {
      expect(hatched(await chart(minutes([0, 58]), { to: to + 5000 }))).toEqual([])
    })
    test('with a reading a minute the last one is up to 4 minutes old: no hatch either', async () => {
      expect(hatched(await chart(minutes([0, 59]), { to: to + 2.9 * M }))).toEqual([])
      expect(hatched(await chart(minutes([0, 59]), { to: to + 3.5 * M }))).toHaveLength(1)
    })
    test('what the picture shows by the hatch at the end is said too: the last value is not of now', async () => {
      const said = (html: string) => html.match(/<svg[^>]*aria-label="([^"]*)"/)![1]
      expect(said(await chart(minutes([0, 10])))).toMatch(/останнє значення 50 [^;]*; останні 50 хв даних немає$/)
      expect(said(await chart(minutes([0, 59])))).not.toMatch(/немає/)
      expect(said(await chart(minutes([0, 10]), { marks: false }))).not.toMatch(/немає/)
    })
    test('now is at the right edge, and no time label under it', async () => {
      const at = { from: from + 3 * M, to: to + 3 * M } // 12:00 is at 562 px, under the word
      const html = await chart(minutes([3, 62]), at)
      const plain = await chart(minutes([3, 62]), { ...at, marks: false })
      expect(text(html)).toMatch(/зараз/)
      expect(text(plain)).not.toMatch(/зараз/)
      expect(html).toMatch(/<line class="now" x1="590" x2="590"/)
      expect(text(plain)).toMatch(/11:30 .*12:00/)
      expect(text(html)).toMatch(/11:30/)
      expect(text(html)).not.toMatch(/12:00/)
    })
    test('what the station did in a gap stays, over the hatch', async () => {
      expect(text(await chart(minutes([0, 5], [40, 59]), { gapNotes: true }))).toMatch(/станція була вимкнена або без навантаження/)
    })
  })
})

describe('DetailPanel', () => {
  test('the grid tile: its voltage and frequency while there is power, «немає» without', async () => {
    expect(text(await render(DetailPanel, { status: status({ soc: 60, gridHz: 50, gridV: 222.1, acIn: 300, inTotal: 300 }), settings }))).toMatch(/Мережа 222,1 V 50,0 Hz/)
    expect(text(await render(DetailPanel, { status: status({ soc: 60, gridV: 0.9 }), settings }))).toMatch(/Мережа немає світла немає/)
  })

  test('old numbers: the time left is counted from when they were read, not from now', async () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 8, 18, 0).getTime() })
    const asOf = new Date(2026, 11, 8, 16, 0).getTime()
    const t = text(await render(DetailPanel, { status: status({ soc: 41, outTotal: 300, minutesLeft: 170 }), settings, stale: true, asOf }))
    vi.useRealTimers()
    expect(t).toMatch(/до 18:50/)
  })

  test('long run time in hours, charge tile amber only when low', async () => {
    const html = await render(DetailPanel, { status: status({ soc: 100, outTotal: 30, minutesLeft: 2000 }), settings })
    expect(text(html)).toMatch(/33 год 20 хв/)
    expect(html).not.toMatch(/class="warn t-value"/)
    const low = await render(DetailPanel, { status: status({ soc: 15, outTotal: 300, minutesLeft: 50 }), settings })
    expect(low).toMatch(/class="warn t-value"/)
  })

  test('charge tile amber when the charge will not last until the scheduled power return', async () => {
    const now = new Date(2026, 10, 30, 12, 30).getTime()
    vi.useFakeTimers({ now })
    vi.stubGlobal('localStorage', { getItem: () => rememberReturn('16:00', now), setItem: () => {} })
    const html = await render(DetailPanel, { status: status({ soc: 41, outTotal: 420, minutesLeft: 170 }), settings })
    vi.unstubAllGlobals()
    vi.useRealTimers()
    expect(html).toMatch(/class="warn t-value"/)
  })

  test('without a link the charge tile does not judge the scheduled return on old numbers', async () => {
    const now = new Date(2026, 10, 30, 12, 30).getTime()
    vi.useFakeTimers({ now })
    vi.stubGlobal('localStorage', { getItem: () => rememberReturn('16:00', now), setItem: () => {} })
    const html = await render(DetailPanel, { status: status({ soc: 41, outTotal: 420, minutesLeft: 170 }), settings, stale: true })
    vi.unstubAllGlobals()
    vi.useRealTimers()
    expect(html).not.toMatch(/class="warn t-value"/)
  })

  test('"Власне споживання" takes the grid tile during an outage, once the battery draw is counted', async () => {
    const draw = { fromBatteryW: 82, outW: 59, lossW: 23 }
    expect(text(await render(DetailPanel, { status: status({ soc: 60, outTotal: 59 }), settings, draw }))).toMatch(/Власне споживання ~23 W з батареї ~82 W/)
    const on = text(await render(DetailPanel, { status: status({ soc: 60, gridHz: 50, acIn: 352, inTotal: 352 }), settings, draw }))
    expect(on).not.toMatch(/Власне споживання/)
    expect(on).toMatch(/Мережа/)
    expect(text(await render(DetailPanel, { status: status({ soc: 60, outTotal: 59 }), settings, draw, stale: true }))).not.toMatch(/Власне споживання/)
  })

  test('charging to a limit below 100 %: the tile says "до межі", not "до повного заряду"', async () => {
    const at80 = decodeSettings(regsFrom({ 13: 5, 66: 100, 67: 800 }))
    const t = text(await render(DetailPanel, { status: status({ soc: 60, gridHz: 50, acIn: 500, inTotal: 500, minutesToFull: 15 }), settings: at80 }))
    expect(t).toMatch(/До межі заряду 15 хв/)
    expect(t).not.toMatch(/повного/)
  })

  test('as tiles: in plain words, what the battery gives warm; without asking, in today’s', () => {
    const s = status({ soc: 41, outTotal: 420, acOutW: 405, acOutV: 230.1, acOutHz: 50, usbA: [15, 0], minutesLeft: 146, outputs: { ac: true, usb: true, dc: false, light: false } })
    const said = (o: object, plain?: boolean) => detailTiles({ status: s, settings, ...o }, plain).map((t) => `${t.label}: ${t.sub}${t.warm ? ' (warm)' : ''}`)
    expect(said({}, true)).toEqual(expect.arrayContaining(['Вхід: мережа 0 · сонце 0', 'Вихід: розетки 405 · USB 15 (warm)', 'Розетки: 50,0 Hz']))
    expect(said({})).toEqual(expect.arrayContaining(['Вхід: AC 0 · DC 0', 'Вихід: AC 405 · USB 15', 'AC-вихід: 50,0 Hz']))
    expect(said({ stale: true }, true)).toContain('Вихід: розетки 405 · USB 15')
    expect(said({ status: { ...s, outputs: { ...s.outputs, ac: false } } }, true)).toContain('Вихід: розетки вимк. · USB 15 (warm)')
  })
})

describe('ScenarioList', () => {
  test('a switch on each of the nine rows, the station’s fault first', async () => {
    vi.stubGlobal('location', { search: '', hash: '' }) // the station looks for ?demo
    const html = await render(ScenarioList, { mode: 'simple' })
    expect(html.match(/role="switch"/g)).toHaveLength(9)
    expect(text(html)).toMatch(/^ ?Станція повідомила про помилку/)
  })
})

describe('ScenarioTiles', () => {
  const tiles = (html: string) => [...html.matchAll(/<button([^>]*)>(.*?)<\/button>/gs)].map(([, a, t]) => [text(t).trim(), /aria-pressed="true"/.test(a)])

  test('the four main notifications as tiles, each with its state; the rest by the link', async () => {
    const { rules } = useScenarios()
    const rule = (id: string) => rules.value.find((r) => r.id === id)!
    const was = rules.value.map((r) => r.on)
    for (const id of ['grid-lost', 'grid-back', 'low']) rule(id).on = true
    rule('charged').on = false
    try {
      const html = await render(ScenarioTiles, {})
      expect(tiles(html)).toEqual([['Світло зникло увімкнено', true], ['Світло є увімкнено', true], ['Мало заряду нижче 20 %', true], ['Повний заряд вимкнено', false]])
      expect(text(html)).toMatch(/Сценарії 3 з 4 увімкнено/)
      expect(html).toMatch(/<a[^>]*href="#site"[^>]*aria-label="Усі сценарії"/)
      rule('low').on = false
      expect(tiles(await render(ScenarioTiles, {}))[2]).toEqual(['Мало заряду вимкнено', false])
      // Its field emptied in «Налаштування»: switched on, it still never fires.
      rule('low').on = true
      Object.assign(rule('low').when[0], { pct: '' })
      expect(tiles(await render(ScenarioTiles, {}))[2]).toEqual(['Мало заряду вкажіть поріг', true])
    } finally {
      Object.assign(rule('low').when[0], { pct: 20 })
      rules.value.forEach((r, i) => (r.on = was[i]))
    }
  })
  test('nowhere to send them yet: said, with the way to allow it', async () => {
    const was = permission.value
    try {
      permission.value = 'default'
      expect(text(await render(ScenarioTiles, {}))).toMatch(/Сповіщення ще не дозволені — нічого не прийде\. Дозволити/)
      telegram.value = { token: 't', chat: '1', name: 'n' }
      expect(text(await render(ScenarioTiles, {}))).not.toMatch(/не дозволені/)
      telegram.value = { token: '', chat: '', name: '' }
      permission.value = 'granted'
      expect(text(await render(ScenarioTiles, {}))).not.toMatch(/не дозволені/)
    } finally {
      telegram.value = { token: '', chat: '', name: '' }
      permission.value = was
    }
  })
})

describe('PortsCard', () => {
  const off = { ac: false, usb: false, dc: false, light: false }
  const ports = (s: Partial<Status>, o: Record<string, unknown> = {}) => {
    const st = { ...useStation(), status: ref(status(s)), settings: ref(settings), live: ref(true), lastUpdate: ref(new Date(2026, 11, 24, 15, 19).getTime()), ...o } as unknown as Station
    return renderToString(createSSRApp({ render: () => h(StationScope, { station: st }, () => h(PortsCard)) }))
  }

  test('each output: on or off, and what it gives; read only, with no switch', async () => {
    const html = await ports({ outTotal: 420, acOutW: 405, usbA: [7.5, 0], usbC: [7.5, 0, 0, 0], outputs: { ...off, ac: true, usb: true } })
    expect(text(html)).toMatch(/Виходи лише читання Розетки 230 V увімкнено 405 W USB увімкнено 15 W 12V Вихід 12 V вимкнено — Лампа вимкнено — Сайт лише дивиться/)
    expect(html).not.toMatch(/<button|<input|role="switch"/)
    expect(html).toMatch(/aria-hidden="true"[^>]*>(?:<!--[^>]*-->)*12V/) // its name says it
  })
  test('12 V is what is left over, so about; the lamp takes its own watt, and says when it calls for help', async () => {
    const all = { outTotal: 433, acOutW: 405, lampW: 1, usbA: [15, 0] as [number, number], outputs: { ac: true, usb: true, dc: true, light: true } }
    expect(text(await ports(all, { settings: ref({ ...settings, lightMode: 'sos' }) }))).toMatch(/Вихід 12 V увімкнено ≈ 12 W Лампа увімкнено · SOS 1 W/)
    expect(text(await ports(all, { settings: ref(null) }))).toMatch(/Лампа увімкнено 1 W/)
  })
  // As measured on 2026-12-28: 7 W with nothing plugged in, 12 with a laptop on USB, 28 with the sockets on as well.
  test('the station itself, by what takes it: each part with its watts and what it is for', async () => {
    const run = { soc: 100, outTotal: 50, minutesToFull: 0, inTotal: 0, gridHz: 0 }
    const at = (own: number) => (2048 * 60) / (50 + own) // the time left that makes it so many watts
    const row = async (s: Partial<Status>) => text(await ports({ ...run, ...s })).match(/Сама станція витрачає на себе, приладам це не йде (.*?) Сайт лише/)?.[1]
    const inverter = (w: string) => `інвертор розеток${w} робить 230 V із батареї; бере своє, поки розетки ввімкнені, навіть порожні`
    const converters = (w: string) => `перетворювачі USB і 12 V${w} втрати на тепло: що більше беруть прилади, то вони більші; сюди ж вентилятор`
    const always = 'плати, екран, Wi-Fi і Bluetooth ~7 W керування, захист батареї й зв’язок: працюють завжди, навіть без приладів; екран бере до 0,5 W'
    const usb = { ...off, usb: true }
    const both = { ...usb, ac: true }
    expect(await row({ minutesLeft: at(12), outputs: usb })).toBe(`~12 W ${converters(' ~5 W')} ${always}`)
    expect(await row({ minutesLeft: at(28), outputs: both })).toBe(`~28 W ${inverter('')} ${converters('')} ${always}`) // which is which is not learned yet
    ownSamples('fossibot-f2400', false).value = Array(10).fill(11)
    expect(await row({ minutesLeft: at(28), outputs: both })).toBe(`~28 W ${inverter(' ~17 W')} ${converters(' ~4 W')} ${always}`)
    expect(await row({ minutesLeft: at(24), outputs: { ...off, ac: true } })).toBe(`~24 W ${inverter(' ~17 W')} ${always}`) // no converter runs
    ownSamples('fossibot-f2400', false).value = []
    expect(await row({ minutesLeft: at(5), outputs: usb })).toBe(`~5 W ${always.replace('~7', '~5')}`) // never more than all of it
    expect(await row({ minutesLeft: at(9), outputs: { ...off, light: true } })).toBe(`~9 W ${always.replace('~7', '~9')}`) // nothing else is on
    expect(await row({ minutesLeft: at(28), outputs: both, gridHz: 50 })).toBeUndefined() // from the grid it is not told
  })
  test('the glossary under the flows tells what «сама станція» of the battery line is', async () => {
    expect(text(await render(Glossary, {}))).toMatch(/Сама станція те, що станція бере на себе, а не віддає приладам\. Найбільше — інвертор розеток: .* Wi-Fi і Bluetooth\./)
  })
  test('old numbers say when they are from, and nothing is lit as if now', async () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 24, 15, 40).getTime() })
    const html = await ports({ outTotal: 405, acOutW: 405, outputs: { ...off, ac: true } }, { live: ref(false) })
    vi.useRealTimers()
    expect(text(html)).toMatch(/Розетки 230 V увімкнено 405 W .*Зв’язку зі станцією немає — це дані на 15:19/)
    expect(html).not.toMatch(/<li[^>]*class="on"/)
  })
})

describe('BatteryDial', () => {
  const dial = (s: ReturnType<typeof status> | null, o: Record<string, unknown> = {}) => {
    const st = { ...useStation(), status: ref(s), settings: ref(settings), live: ref(true), lastUpdate: ref(new Date(2026, 11, 24, 15, 19).getTime()), deviceName: ref('POWER-0084'), ...o } as unknown as Station
    return renderToString(createSSRApp({ render: () => h(StationScope, { station: st }, () => h(BatteryDial)) }))
  }
  const lit = (html: string) => (html.match(/<line[^>]*class="on"/g) ?? []).length

  test('the charge as a dial of sixty ticks, how long it lasts, and what comes in, goes out and where it stops', async () => {
    const html = await dial(status({ soc: 41, outTotal: 420, minutesLeft: 146 }))
    expect(text(html)).toMatch(/Батарея .*Від батареї 41 % до 17:45 · 0,84 kWh 0 W Вхід 420 W Вихід 100 % Межа/)
    expect(html.match(/<line/g)).toHaveLength(61)
    expect(lit(html)).toBe(25) // 0, 1⅔ … 40 %
    expect(html).toMatch(/class="[^"]*\bwarn\b/)
  })
  test('charging: when it is full, or at its limit; on the grid with nothing to charge — no time', async () => {
    const charging = { gridHz: 50, acIn: 600, inTotal: 600, outTotal: 50, minutesToFull: 190 }
    expect(text(await dial(status({ soc: 62, ...charging })))).toMatch(/Заряджається 62 % повна о 18:29 · 1,27 kWh/)
    expect(text(await dial(status({ soc: 62, ...charging }), { settings: ref({ ...settings, chargeLimit: 80 }) }))).toMatch(/до 80 % о 18:29 · 1,27 kWh .* 80 % Межа/)
    expect(text(await dial(status({ soc: 100, gridHz: 50, acIn: 50, inTotal: 50, outTotal: 50 })))).toMatch(/Від мережі 100 % 2,05 kWh/)
  })
  test('over two days: said so, never a clock of the wrong day; empty: no tick is lit', async () => {
    expect(text(await dial(status({ soc: 80, outTotal: 10, minutesLeft: 60 * 60 })))).toMatch(/80 % понад 2 доби · 1,64 kWh/)
    expect(lit(await dial(status({ soc: 0 })))).toBe(0)
  })
  test('old numbers say so; the limit not read yet is a dash', async () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 24, 15, 40).getTime() })
    const t = text(await dial(status({ soc: 41, outTotal: 420, minutesLeft: 146 }), { live: ref(false), settings: ref(null) }))
    vi.useRealTimers()
    expect(t).toMatch(/Немає зв’язку 41 %/)
    expect(t).toMatch(/це дані на 15:19/)
    expect(t).toMatch(/— Межа/)
  })
})

describe('DevicesSection', () => {
  test('the line under the heading is there in both modes: switching the mode does not shift the cards', async () => {
    vi.stubGlobal('location', { search: '', hash: '' }) // the station looks for ?demo
    // Both texts are always there, one hidden: the line is as tall as the longer one in either mode, at any width.
    const simple = await render(DevicesSection, { mode: 'simple' })
    expect(simple).toMatch(/class="off"[^>]*>Показано всі цифри/)
    expect(simple).not.toMatch(/class="off"[^>]*>Потрібні всі цифри/)
    const detail = await render(DevicesSection, { mode: 'detail' })
    expect(detail).toMatch(/class="off"[^>]*>Потрібні всі цифри/)
    expect(detail).not.toMatch(/class="off"[^>]*>Показано всі цифри/)
  })
})

describe('MetricsTable', () => {
  test('the total out is the station’s own reading, as received, like the times', () => {
    // A laptop on USB-C: the pages say 59 W, as the ports do; the table keeps register 39.
    const s = decodeStatus(regsFrom({ 34: 587, 39: 50, 41: 0x0200, 56: 1000, 59: 1755 }))
    expect(s.outTotal).toBe(59)
    expect(metricGroups(s, null).flatMap((g) => g.rows).find((r) => r.reg === '39')!.value).toBe('50 W')
  })
})

describe('EnergyFlowCard', () => {
  const on = { usb: true, dc: false, ac: true, light: false }
  const discharging = status({ soc: 41, outTotal: 420, acOutW: 405, usbA: [7.5, 0], usbC: [7.5, 0, 0, 0], outputs: on })
  const charging = status({ soc: 60, gridHz: 50, acIn: 1100, inTotal: 1100, outTotal: 150, acOutW: 135, usbA: [7.5, 0], usbC: [7.5, 0, 0, 0], outputs: on })
  afterEach(() => (flowView.value = 'ring'))

  test('at 100 % still taking power: «Вирівнює комірки», not «Заряджається»', async () => {
    const t = text(await render(EnergyFlowCard, { status: status({ soc: 100, gridHz: 50, acIn: 112, inTotal: 112, minutesToFull: 1, balancing: true }) }))
    expect(t).toMatch(/Вирівнює комірки/)
    expect(t).not.toMatch(/Заряджається/)
  })

  test('«Кільце»: sources, the charge in the ring, each output with its watts, what the appliances take', async () => {
    const t = text(await render(EnergyFlowCard, { status: discharging }))
    expect(t).toMatch(/Від батареї/)
    expect(t).toMatch(/Мережа немає/)
    expect(t).toMatch(/41 %/)
    expect(t).toMatch(/Розетки 230 V 405 W/)
    expect(t).toMatch(/USB 15 W/)
    expect(t).toMatch(/Прилади беруть 420 W/)
  })

  test('with the sun covering part of it, the appliances take what goes out, not what the battery loses', async () => {
    expect(text(await render(EnergyFlowCard, { status: { ...discharging, dcIn: 20, inTotal: 20 } }))).toMatch(/Прилади беруть 420 W/)
  })

  test('the badge agrees with the heading: a few watts from the battery, and the sun covering the whole load', async () => {
    const usb = text(await render(EnergyFlowCard, { status: status({ soc: 50, outTotal: 3, usbA: [3, 0], outputs: on, minutesLeft: 600 }) }))
    expect(usb).toMatch(/Заряду вистачить до/)
    expect(usb).toMatch(/Від батареї/)
    expect(usb).not.toMatch(/Без навантаження/)
    const sun = text(await render(EnergyFlowCard, { status: status({ soc: 50, dcIn: 100, inTotal: 100, outTotal: 100, acOutW: 100, outputs: on }) }))
    expect(sun).toMatch(/Від сонця/)
    expect(sun).not.toMatch(/Без навантаження/)
  })

  test('only live flows run: the grid line runs while charging, not while the grid is off', async () => {
    const run = (html: string) => (html.match(/class="flow[^"]*live/g) ?? []).length
    expect(run(await render(EnergyFlowCard, { status: discharging }))).toBe(4) // sockets and USB, wide and narrow drawing
    const html = await render(EnergyFlowCard, { status: charging })
    expect(run(html)).toBe(6)
    expect(text(html)).toMatch(/Заряджається/)
    expect(text(html)).toMatch(/Батарея отримує 950 W/)
  })

  test('«Циферблат»: the charge on sixty ticks, each source and output with its watts; only what runs is dashed', async () => {
    flowView.value = 'dial'
    const html = await render(EnergyFlowCard, { status: discharging })
    expect(text(html)).toMatch(/Мережа немає Сонце немає Від батареї 41 % 0,84 kWh Розетки 230 V 405 W USB 15 W 12V Вихід 12 V вимкнено/) // «12V» is the sign in its circle
    expect(html).toMatch(/role="img" aria-label="Мережа: немає; сонце: немає; заряд 41 %; Розетки 230 V: 405 W; USB: 15 W; Вихід 12 V: вимкнено"/)
    expect(html.match(/class="flow[^"]*live/g)).toHaveLength(4) // sockets and USB, wide and tall
    expect(html.match(/class="tick on"/g)).toHaveLength(2 * 25) // 0…24 of 60 at 41 %, in both drawings
    const in_ = await render(EnergyFlowCard, { status: charging })
    expect(in_.match(/class="flow[^"]*live/g)).toHaveLength(6) // the grid too
    expect(text(in_)).toMatch(/Мережа 1100 W .*Заряджається 60 %/)
    expect(await render(EnergyFlowCard, { status: discharging, stale: true })).toMatch(/class="[^"]*still/)
  })

  test('«Стрічка» and «Дуги» are chosen in the settings', async () => {
    flowView.value = 'strip'
    expect(text(await render(EnergyFlowCard, { status: discharging }))).toMatch(/Дім бере 420 W/)
    flowView.value = 'arcs'
    const t = text(await render(EnergyFlowCard, { status: charging }))
    expect(t).toMatch(/Вхід 1100 W/)
    expect(t).toMatch(/Вихід 150 W/)
  })

  test('«Стрічка»: the input arrow runs while power comes in, even when it all goes straight out', async () => {
    flowView.value = 'strip'
    const html = await render(EnergyFlowCard, { status: status({ soc: 50, dcIn: 100, inTotal: 100, outTotal: 100, acOutW: 100, outputs: on }) })
    const arrow = (h: string) => h.match(/class="([^"]*\barrow in\b[^"]*)"/)?.[1].split(' ')
    expect(arrow(html)).toContain('on')
    expect(arrow(await render(EnergyFlowCard, { status: discharging }))).not.toContain('on')
  })

  test('old numbers: the card says so and nothing runs', async () => {
    const html = await render(EnergyFlowCard, { status: discharging, stale: true })
    expect(text(html)).toMatch(/Немає зв’язку/)
    expect(html).toMatch(/class="[^"]*still/)
  })

  test('the station page shows the drawing or, with «Текст», the runway card and the text tiles — never both', async () => {
    useStation().status.value = discharging
    const drawn = text(await render(StationView, { mode: 'simple' }))
    expect(drawn).toMatch(/Прилади беруть 420 W/)
    expect(drawn).not.toMatch(/Віддає зараз/)
    expect(drawn).not.toMatch(/Коли дадуть світло\?/) // the runway lives in the drawing's card now
    flowView.value = 'text'
    const plain = text(await render(StationView, { mode: 'simple' }))
    expect(plain).toMatch(/Віддає зараз 420 W/)
    expect(plain).toMatch(/Коли дадуть світло\?/)
    expect(plain).not.toMatch(/Прилади беруть/)
  })

  test('what the battery really gives and what the station spends itself, once it is counted', async () => {
    const draw = { fromBatteryW: 82, outW: 59, lossW: 23 }
    expect(text(await render(EnergyFlowCard, { status: discharging, draw }))).toMatch(/З батареї йде ~82 W: 59 W приладам, ~23 W — на саму станцію \(за 30 хв\)/)
    expect(text(await render(EnergyFlowCard, { status: discharging }))).not.toMatch(/З батареї йде/)
    expect(text(await render(EnergyFlowCard, { status: discharging, draw, stale: true }))).not.toMatch(/З батареї йде/)
  })

  test('the station page counts the draw from the recorded minutes', async () => {
    const t0 = new Date(2026, 11, 8, 12, 0).getTime()
    const st = useStation()
    st.status.value = discharging
    st.history.value = Array.from({ length: 31 }, (_, i) => ({ t: t0 + i * 60_000, soc: Math.round((80 - (i * 2) / 30) * 10) / 10, inW: 0, outW: 59, grid: false }))
    st.lastUpdate.value = t0 + 31 * 60_000
    st.state.value = 'connected'
    const t = text(await render(StationView, { mode: 'simple' }))
    st.history.value = []
    st.state.value = 'idle'
    expect(t).toMatch(/З батареї йде ~82 W: 59 W приладам, ~23 W — на саму станцію/)
  })

  test('no reading yet: «підключено» only while the link is up, not while it is being made again', async () => {
    const st = useStation()
    const was = st.status.value
    st.status.value = null
    st.state.value = 'reconnecting'
    const again = text(await render(StationView, { mode: 'simple' }))
    st.state.value = 'connected'
    const up = text(await render(StationView, { mode: 'simple' }))
    st.state.value = 'idle'
    st.status.value = was
    expect(again).toMatch(/Підключаюсь до станції, чекаю перші дані…/)
    expect(again).not.toMatch(/Станцію підключено/)
    expect(up).toMatch(/Станцію підключено, чекаю перші дані…/)
  })

  test('the draw at once, from the station’s forecast, with the 30-minute average after it when there is one', async () => {
    const instant = { fromBatteryW: 97, outW: 42, lossW: 55 }
    const draw = { fromBatteryW: 98, outW: 50, lossW: 48 }
    const s = { ...discharging, outTotal: 42, acOutW: 27 }
    expect(text(await render(EnergyFlowCard, { status: s, instant, draw }))).toMatch(/З батареї йде ~97 W: USB 15 W, розетки 27 W, сама станція ~55 W \(за 30 хв у середньому ~48 W\)/)
    const alone = text(await render(EnergyFlowCard, { status: s, instant }))
    expect(alone).toMatch(/сама станція ~55 W/)
    expect(alone).not.toMatch(/за 30 хв/)
    expect(text(await render(EnergyFlowCard, { status: discharging, instant, stale: true }))).not.toMatch(/З батареї йде/)
  })

  test('who takes how much adds up to what the battery gives; what has no reading of its own is named by what is on', () => {
    const line = (o: Partial<Status>, on2: Partial<Status['outputs']> = {}) => {
      const s = status({ outTotal: 59, usbC: [58.5, 0, 0, 0], outputs: { usb: true, dc: false, ac: false, light: false, ...on2 }, ...o })
      return useDrawLines({ status: s, instant: { fromBatteryW: s.outTotal + 4, outW: s.outTotal, lossW: 4 } }).drawLine.value
    }
    // The live case of 2026-12-28: a laptop on USB-C, the sockets off.
    expect(line({})).toBe('З батареї йде ~63 W: USB 59 W, розетки 0 W, сама станція ~4 W')
    expect(line({ outTotal: 60, lampW: 1 }, { light: true })).toBe('З батареї йде ~64 W: USB 59 W, розетки 0 W, лампа 1 W, сама станція ~4 W')
    expect(line({ outTotal: 89 }, { dc: true })).toBe('З батареї йде ~93 W: USB 59 W, розетки 0 W, вихід 12 V ~30 W, сама станція ~4 W')
    expect(line({ outTotal: 90, lampW: 1 }, { dc: true, light: true })).toBe('З батареї йде ~94 W: USB 59 W, розетки 0 W, вихід 12 V ~30 W, лампа 1 W, сама станція ~4 W')
    expect(line({ outTotal: 62 })).toBe('З батареї йде ~66 W: USB 59 W, розетки 0 W, інше ~3 W, сама станція ~4 W')
    expect(line({ outTotal: 60, lampW: 1 }, { dc: true, light: true })).toBe('З батареї йде ~64 W: USB 59 W, розетки 0 W, лампа 1 W, сама станція ~4 W')
  })

  test('the station page counts the draw from the forecast at once', async () => {
    const st = useStation()
    st.status.value = { ...discharging, soc: 80.5, outTotal: 42, acOutW: 27, minutesLeft: 1016 }
    st.state.value = 'connected'
    const t = text(await render(StationView, { mode: 'simple' }))
    st.state.value = 'idle'
    expect(t).toMatch(/З батареї йде ~97 W: USB 15 W, розетки 27 W, сама станція ~55 W/)
  })

  test('the card says how long the charge lasts, at the top', async () => {
    vi.useFakeTimers({ now: new Date(2026, 10, 30, 12, 30).getTime() })
    const t = text(await render(EnergyFlowCard, { status: { ...discharging, minutesLeft: 91 } }))
    expect(t).toMatch(/Заряду вистачить до 14:01 ще 1 год 31 хв, якщо споживання не зміниться/)
    vi.useRealTimers()
  })

  test('with the schedule time: whether the charge reaches it, under the drawing; with the grid on, no field', async () => {
    const now = new Date(2026, 10, 30, 12, 30).getTime()
    vi.useFakeTimers({ now })
    vi.stubGlobal('localStorage', { getItem: () => rememberReturn('16:00', now), setItem: () => {} })
    const short = text(await render(EnergyFlowCard, { status: { ...discharging, minutesLeft: 170 } }))
    expect(short).toMatch(/Світло за графіком о/)
    expect(short).toMatch(/Світло ~16:00: не вистачить ~40 хв\. Тримайте навантаження до 340 W \(зараз 420 W\)\./)
    const enough = text(await render(EnergyFlowCard, { status: { ...discharging, minutesLeft: 400 } }))
    expect(enough).toMatch(/Світло ~16:00: дотягне із запасом 3 год 10 хв\./)
    expect(text(await render(EnergyFlowCard, { status: charging }))).not.toMatch(/Світло за графіком о/)
    vi.useRealTimers()
  })

  test('sockets giving less than the station spends itself: the card says so and what to do', async () => {
    const small = { ...discharging, outTotal: 42, acOutW: 42, usbA: [0, 0] as [number, number], usbC: [0, 0, 0, 0] as [number, number, number, number] }
    const instant = { fromBatteryW: 97, outW: 42, lossW: 55 }
    expect(text(await render(EnergyFlowCard, { status: small, instant }))).toMatch(/Розетки віддають ~42 W, а станція сама бере ~55 W/)
    const empty = text(await render(EnergyFlowCard, { status: { ...small, outTotal: 0, acOutW: 0 }, instant: { fromBatteryW: 55, outW: 0, lossW: 55 } }))
    expect(empty).toMatch(/Розетки увімкнені, але нічого не беруть, а станція сама бере ~55 W/)
    // A laptop taking a little more for a moment does not hide it: 61 W out, 42 W own still shows.
    expect(text(await render(EnergyFlowCard, { status: { ...small, outTotal: 61, acOutW: 61 }, instant: { fromBatteryW: 103, outW: 61, lossW: 42 } }))).toMatch(/Розетки віддають ~61 W, а станція сама бере ~42 W/)
    expect(text(await render(EnergyFlowCard, { status: discharging, instant: { fromBatteryW: 480, outW: 420, lossW: 60 } }))).not.toMatch(/Розетки віддають/)
    expect(text(await render(EnergyFlowCard, { status: small, instant, stale: true }))).not.toMatch(/Розетки віддають/)
    expect(text(await render(EnergyFlowCard, { status: { ...small, outputs: { ...small.outputs, dc: true } }, instant }))).toMatch(/Розетки віддають ~42 W/) // read alone, also with 12 V on
  })

  test('with nothing typed, the power-return time comes from the DTEK schedule and says so', async () => {
    const now = new Date(2026, 11, 8, 14, 10).getTime()
    vi.useFakeTimers({ now })
    const mem = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => mem.set(k, v) })
    const sch = useSchedule()
    sch.queue.value = '14.1'
    await nextTick() // the queue's watcher empties the days first
    sch.days.value = { '2026-12-08': [...'111111112222222222222111112222222222222111112222'].map((c) => c === '1') }
    const html = await render(EnergyFlowCard, { status: { ...discharging, minutesLeft: 170 } })
    sch.queue.value = ''
    await nextTick()
    vi.useRealTimers()
    expect(html).toMatch(/value="19:30"/)
    expect(text(html)).toMatch(/з графіка черги 14\.1/)
  })

  test('once the station’s own draw without sockets is learned, the hint says how long the charge would last without them', async () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 8, 18, 0).getTime() })
    ownSamples('fossibot-f2400', false).value = Array(10).fill(8)
    const s = status({ soc: 80.5, outTotal: 42, acOutW: 42, minutesLeft: 1016, outputs: { usb: false, dc: false, ac: true, light: false } })
    const t = text(await render(EnergyFlowCard, { status: s, instant: { fromBatteryW: 97, outW: 42, lossW: 55 } }))
    const floored = text(await render(EnergyFlowCard, { status: { ...s, floor: 10 }, instant: { fromBatteryW: 97, outW: 42, lossW: 55 } }))
    ownSamples('fossibot-f2400', false).value = []
    vi.useRealTimers()
    // 80.5 % of 2048 Wh at 42 W + 8 W: about 33 hours.
    expect(t).toMatch(/Без розеток вистачило б приблизно до післязавтра 02:58 \(станція без них бере ~8 W\)\./)
    expect(floored).toMatch(/Без розеток вистачило б приблизно до завтра 22:52/) // to 10 %: four hours less
  })

  test('without sockets for over two days, or with nothing drawn at all: «понад 2 доби», never a clock of the wrong day', async () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 8, 18, 0).getTime() })
    const idle = status({ soc: 100, outTotal: 0, acOutW: 0, minutesLeft: 2200, outputs: { usb: false, dc: false, ac: true, light: false } })
    const instant = { fromBatteryW: 55, outW: 0, lossW: 55 }
    ownSamples('fossibot-f2400', false).value = Array(10).fill(8)
    const long = text(await render(EnergyFlowCard, { status: idle, instant }))
    ownSamples('fossibot-f2400', false).value = Array(10).fill(0)
    const none = text(await render(EnergyFlowCard, { status: idle, instant }))
    ownSamples('fossibot-f2400', false).value = []
    vi.useRealTimers()
    expect(long).toMatch(/Без розеток вистачило б понад 2 доби \(станція без них бере ~8 W\)\./)
    expect(none).toMatch(/Без розеток вистачило б понад 2 доби/)
  })

  test('the load advice leaves room for what the station spends itself', async () => {
    const now = new Date(2026, 11, 8, 12, 30).getTime()
    vi.useFakeTimers({ now })
    vi.stubGlobal('localStorage', { getItem: () => rememberReturn('08:30', now), setItem: () => {} })
    const s = { ...discharging, soc: 80.5, outTotal: 42, acOutW: 42, minutesLeft: 1016 }
    const t = text(await render(EnergyFlowCard, { status: s, instant: { fromBatteryW: 97, outW: 42, lossW: 55 } }))
    vi.useRealTimers()
    expect(t).toMatch(/Тримайте навантаження до 20 W \(зараз 42 W\)/)
  })

  test('a station’s card in «Пристрої» draws the arcs; with «Текст», the charge as a number', async () => {
    vi.stubGlobal('location', { search: '', hash: '' })
    useStation().status.value = discharging
    useStation().id.value = 'POWER-0084' // a station that was connected, not the new visitor's blank
    const drawn = await render(DevicesSection, { mode: 'simple' })
    expect(drawn).toMatch(/aria-label="Заряд 41 %; вхід 0 W; вихід 420 W"/)
    expect(text(drawn)).toMatch(/Вхід 0 W Вихід 420 W/)
    expect(drawn).toMatch(/<a[^>]*class="device"[^>]*href="#station"|<a[^>]*href="#station"[^>]*class="device"/) // the whole card opens the station
    expect(drawn).not.toMatch(/Детальніше/)
    // The detailed rows do not say again in words what the arcs show.
    const detail = text(await render(DevicesSection, { mode: 'detail' }))
    expect(detail.match(/Вихід/g)).toHaveLength(1)
    expect(detail).toMatch(/Мережа немає/)
    flowView.value = 'text'
    const plain = await render(DevicesSection, { mode: 'simple' })
    expect(plain).not.toMatch(/aria-label="Заряд/)
    expect(plain).toMatch(/class="value"[^>]*>41 %/)
    useStation().id.value = null
  })
})

describe('OutagesCard', () => {
  const o = { start: new Date(2026, 11, 8, 8, 0).getTime(), end: new Date(2026, 11, 8, 12, 0).getTime(), minutes: 240, usedKWh: 0.2, ownKWh: 0.19, socFrom: 90, socTo: 70.9 }
  const now = new Date(2026, 11, 8, 13, 0).getTime()

  test('a row says what the battery gave: to the appliances and to the station itself, once counted', () => {
    expect(outageLine(o, now).used).toBe('з батареї 0,39 kWh: 0,20 приладам, ~0,19 — на саму станцію · 90 → 71 %')
    expect(outageLine({ ...o, ownKWh: null }, now).used).toBe('витрачено 0,20 kWh · 90 → 71 %')
  })
  test('in parts: when and how long, the charge, what the battery gave and where it went', () => {
    expect(outageParts(o, now)).toEqual({ when: 'Сьогодні 08:00–12:00', long: '4 год', soc: '90 → 71 %', kwh: '0,39 kWh', split: '0,20 приладам, ~0,19 — на саму станцію', going: false })
    expect(outageParts({ ...o, ownKWh: null }, now)).toMatchObject({ kwh: '0,20 kWh', split: 'лише приладам' })
    // The site was closed for a part of it: the charge lost then went to both.
    expect(outageParts({ ...o, mixed: true, ownKWh: null }, now)).toMatchObject({ kwh: '0,20 kWh', split: 'приладам і самій станції' })
    expect(outageParts({ ...o, mixed: true }, now)).toMatchObject({ kwh: '0,39 kWh', split: 'приладам і самій станції' })
    expect(outageParts({ ...o, end: null, minutes: 300 }, now)).toMatchObject({ when: 'Сьогодні з 08:00', long: 'триває 5 год', going: true })
    const night = { ...o, start: new Date(2026, 11, 7, 22, 10).getTime(), end: new Date(2026, 11, 8, 1, 30).getTime(), minutes: 200 }
    expect(outageParts(night, now).when).toBe('Вчора 22:10–сьогодні 01:30')
    expect(outageLine(night, now).when).toBe('Вчора 22:10–сьогодні 01:30 · 3 год 20 хв')
  })
})

describe('ScheduleCard', () => {
  const TODAY = '111111112222222222222111112222222222222111112222' // 14.1 of ДнЕМ on 2026-12-08
  // A station on line, charging 62 % at 0,2 % a minute, 50 W of appliances; with its sockets on it spends 45 W itself.
  const station = (state = 'connected') =>
    ({
      status: ref(state === 'connected' ? status({ soc: 62, gridHz: 50, acIn: 600, inTotal: 600, outTotal: 50, minutesToFull: 190 }) : null),
      settings: ref(settings), state: ref(state), live: ref(state === 'connected'), history: ref([]), deviceName: ref('POWER-0084'),
      driver: { id: 'card-test', model: 'FOSSiBOT F2400', capacityWh: 2048, acOn: () => true, chargeSteps: [300, 500, 700, 900, 1100] },
    }) as unknown as Station
  beforeEach(() => (scheduleFolded.value = false)) // the hours: a test that wants it folded says so
  async function card(stations: Station[]) {
    vi.useFakeTimers({ now: new Date(2026, 11, 8, 11, 50).getTime() })
    const sch = useSchedule()
    sch.queue.value = '14.1'
    await nextTick() // the queue's watcher empties the days first
    sch.days.value = { '2026-12-08': [...TODAY].map((c) => c === '1') }
    const html = await render(ScheduleCard, { stations })
    sch.queue.value = ''
    await nextTick()
    vi.useRealTimers()
    return html
  }

  test('the whole day hour by hour with a line at now; the charge recorded before it, a forecast after', async () => {
    ownSamples('card-test', true).value = Array(10).fill(45)
    const st = station()
    st.history.value = [{ t: new Date(2026, 11, 8, 9, 0).getTime(), soc: 55, inW: 0, outW: 50, grid: true }]
    const t = text(await card([st]))
    ownSamples('card-test', true).value = []
    expect(t).toMatch(/Світло і заряд по годинах · черга 14\.1/)
    expect(t).toMatch(/О 13:00 світло зникне на 6 год 30 хв\. Заряду вистачить: о 13:00 у станції буде близько 76 %, а коли світло повернеться о 19:30 — близько 46 %\./)
    expect(t).toMatch(/Без світла 04:00–10:30 Без світла 13:00–19:30 Без світла з 22:00 зараз 11:50 · 62 %/)
    expect(t).toMatch(/00 01 02 .* 22 23 Світло Заряд, %/)
    expect(t).toMatch(/— 55 — — ≈64 ≈76 ≈71/) // 8:00 not recorded, 9:00 recorded, 10:00 and 11:00 not
    expect(t).toMatch(/Заряд до зараз — як його записав сайт \(«—»: даних від станції тоді не було\).*якщо прилади братимуть стільки ж, як зараз \(~50 W\), а станція сама ~45 W/)
    expect(t).toMatch(/Коли світло є, станція заряджається від мережі\./) // it is charging now
    expect(t).toMatch(/Змінити чергу/)
    // Only today is published: why there is no «Завтра».
    expect(t).toMatch(/Графік на завтра ДТЕК ще не опублікував — він з’явиться тут, щойно вийде\./)
  })
  test('the station read every other minute (not held, a tab in the background): each hour still shows its charge', async () => {
    const st = station()
    const from = new Date(2026, 11, 8, 7, 1).getTime()
    st.history.value = Array.from({ length: 145 }, (_, i) => ({ t: from + i * 120_000, soc: 55, inW: 0, outW: 50, grid: true }))
    expect(text(await card([st]))).toMatch(/Заряд, % (— ){7}55 55 55 55 55 —/) // 0:00–6:00 not recorded; 7:00–11:00 from 7:01, 8:59/9:01…
  })
  test('what the stations saw today against the schedule: a row under the light, said under the hours; folded, since when', async () => {
    ownSamples('card-test', true).value = Array(10).fill(45)
    const st = station()
    const t0 = new Date(2026, 11, 8).getTime()
    // Off 04:05–10:40 and again from 11:20, every minute recorded until now.
    st.history.value = Array.from({ length: 11 * 60 + 50 }, (_, i) => ({ t: t0 + i * 60_000, soc: 60, inW: 0, outW: 50, grid: !((i >= 245 && i < 640) || i >= 680) }))
    st.status.value = status({ soc: 62, outTotal: 50 })
    const open = text(await card([st]))
    scheduleFolded.value = true
    const folded = text(await card([st]))
    ownSamples('card-test', true).value = []
    expect(open).toMatch(/Світло Фактично Заряд, %/)
    expect(open).toMatch(/Фактично світла не було: 04:05–10:40, з 11:20 — 7 год 5 хв\. Поза графіком — 40 хв, а під час графіка світло ще було 5 хв\./)
    expect(folded).toMatch(/зараз · з 11:20 без світла · 62 %/) // the schedule had power then: since when, the station says
    expect(folded).toMatch(/Сьогодні без світла 7 год 5 хв — на 35 хв більше, ніж за графіком\./)
  })
  test('folded until the user unfolds it, and then kept unfolded', async () => {
    const fresh = async (stored: string | null) => {
      vi.resetModules()
      vi.stubGlobal('localStorage', { getItem: () => stored, setItem: () => {} })
      return (await import('./scheduleFolded')).scheduleFolded.value
    }
    expect(await fresh(null)).toBe(true)
    expect(await fresh('0')).toBe(false)
  })
  test('folded by the chevron: now and the next two things that happen, instead of the hours', async () => {
    ownSamples('card-test', true).value = Array(10).fill(45)
    scheduleFolded.value = true
    const folded = await card([station()])
    scheduleFolded.value = false
    const open = await card([station()])
    ownSamples('card-test', true).value = []
    expect(folded).toMatch(/aria-expanded="false" aria-label="Розгорнути"/)
    expect(text(folded)).toMatch(/зараз світло є · 62 % о 13:00 світло зникне на 6 год 30 хв · ≈76 % о 19:30 світло повернеться · ≈46 %/)
    expect(text(folded)).not.toMatch(/Заряд, %|Змінити чергу|О 13:00 світло зникне/)
    expect(open).toMatch(/aria-expanded="true" aria-label="Згорнути"/)
    expect(text(open)).not.toMatch(/світло зникне на 6 год 30 хв ·/)
  })
  test('what each grid charge power gives by the outage, folded and not; a station switched off from its last seen charge', async () => {
    const st = station('idle')
    st.history.value = [{ t: new Date(2026, 11, 8, 9, 12).getTime(), soc: 41, inW: 0, outW: 0, grid: false }]
    scheduleFolded.value = true
    const folded = text(await card([st]))
    scheduleFolded.value = false
    const open = text(await card([st]))
    // 70 min to 13:00 from 41 %; the station is set to 1100 W.
    const plan = /Якщо поставити станцію на зарядку зараз, до відключення о 13:00 вона набере: 300 W ≈58 % 500 W ≈69 % 700 W ≈81 % 900 W ≈89 % 1100 W · як у станції ≈93 % Зараз 41 % — так сайт бачив станцію сьогодні о 09:12\. Потужність зарядки міняється в станції або в BrightEMS\./
    expect(folded).toMatch(plan)
    expect(folded).toMatch(/світло повернеться · ≈41 % Якщо поставити/) // under the chain; switched off, the charge stays
    expect(open).toMatch(plan)
    expect(open).toMatch(/О 13:00 світло зникне на 6 год 30 хв\. Якщо поставити/) // under the lead, over the hours
    expect(open).toMatch(/BrightEMS\. Без світла 04:00–10:30/)
  })
  test('a station switched off: its last seen charge stays — switched off, it does not drain — and no «вистачить»', async () => {
    const st = station('idle')
    st.history.value = [{ t: new Date(2026, 11, 8, 9, 12).getTime(), soc: 60, inW: 0, outW: 0, grid: false }] // seen last at 09:12 with 60 %
    const t = text(await card([st]))
    expect(t).toMatch(/О 13:00 світло зникне на 6 год 30 хв\./)
    expect(t).not.toMatch(/Заряду (не )?вистачить/)
    expect(t).toMatch(/далі — прогноз: 60 %, як сайт бачив станцію сьогодні о 09:12: вимкнена станція не розряджається\. Зарядку від мережі не рахую: сайт ще не бачив станцію в розетці\./)
    expect(t).not.toMatch(/Станція не на зв’язку/)
    // The marker at now says the charge is the one last seen, with its time, not «зараз».
    expect(t).toMatch(/востаннє 09:12 · 60 %/)
    expect(t).not.toMatch(/зараз \d\d:\d\d/)
  })
  test('the station not on line: the schedule alone, and why there is no charge', async () => {
    const t = text(await card([station('idle')]))
    expect(t).toMatch(/О 13:00 світло зникне на 6 год 30 хв\./)
    expect(t).not.toMatch(/Заряду вистачить|≈/)
    expect(t).toMatch(/Станція не на зв’язку з сайтом — тому заряд далі не рахую/)
  })
  test('the day the clocks go forward: an outage sits under its own hours, not an hour early', async () => {
    vi.stubEnv('TZ', 'Europe/Kyiv')
    vi.useFakeTimers({ now: new Date(2026, 2, 29, 6, 0).getTime() })
    const sch = useSchedule()
    sch.queue.value = '14.1'
    await nextTick()
    sch.days.value = { '2026-03-29': Array.from({ length: 48 }, (_, i) => !(i >= 16 && i < 24)) } // off 08:00–12:00
    const html = await render(ScheduleCard, { stations: [] })
    sch.queue.value = ''
    await nextTick()
    vi.useRealTimers()
    vi.unstubAllEnvs()
    const tint = html.match(/class="tint" style="left:([\d.]+)%;width:([\d.]+)%/)
    expect(tint && [Math.round(+tint[1] * 100) / 100, Math.round(+tint[2] * 100) / 100]).toEqual([33.33, 16.67]) // 8/24 and 4/24
  })

  test('a visitor with no station yet: asked to connect one, not told it is off line', async () => {
    const blank = station('idle')
    blank.deviceName.value = null
    for (const t of [text(await card([])), text(await card([blank]))]) {
      expect(t).toMatch(/О 13:00 світло зникне на 6 год 30 хв\./)
      expect(t).toMatch(/Підключіть станцію — і тут буде її заряд по годинах\./)
      expect(t).not.toMatch(/не на зв’язку/)
    }
  })
  test('nothing without a queue; on «Огляд» a field for it in its place', async () => {
    expect(await render(ScheduleCard, { stations: [] })).not.toMatch(/Світло і заряд|Графік відключень/)
    const html = await render(ScheduleCard, { stations: [], askQueue: true })
    expect(text(html)).toMatch(/Графік відключень ДТЕК Вкажіть свою чергу/)
    expect(html).toMatch(/<label for="([^"]+)"[^>]*>Черга<\/label><input id="\1"/)
    expect(text(html)).toMatch(/Показати графік/)
  })
  test('with nothing loaded yet it says whether it is loading or failed, not that there is no schedule', async () => {
    const sch = useSchedule()
    sch.queue.value = '14.1'
    await nextTick()
    const loading = text(await render(ScheduleCard, { stations: [] }))
    sch.state.value = 'error'
    const failed = text(await render(ScheduleCard, { stations: [] }))
    sch.state.value = 'no-queue'
    const unknown = text(await render(ScheduleCard, { stations: [] }))
    sch.queue.value = ''
    await nextTick()
    expect(loading).toMatch(/Завантажую графік…/)
    expect(loading).not.toMatch(/графіка ще немає/)
    expect(failed).toMatch(/Не вдалося завантажити графік\. Спробую знову за 15 хв\./)
    expect(unknown).toMatch(/У графіку ДнЕМ немає черги 14\.1\./)
  })
  test('emergency outages: why there is no schedule; over one, that it may not hold — of no day, the file names none', async () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 8, 11, 50).getTime() })
    const sch = useSchedule()
    sch.queue.value = '14.1'
    await nextTick()
    sch.state.value = 'emergency'
    const none = text(await render(ScheduleCard, { stations: [] }))
    sch.days.value = { '2026-12-08': Array(48).fill(true) }
    const today = text(await render(ScheduleCard, { stations: [] }))
    sch.queue.value = ''
    await nextTick()
    vi.useRealTimers()
    expect(none).toMatch(/Діють екстрені відключення — графіка зараз немає, світло можуть вимкнути будь-коли\./)
    expect(none).not.toMatch(/Графіка на сьогодні ще немає/)
    expect(today).toMatch(/Оголошено екстрені відключення — графік може не діяти, світло можуть вимкнути будь-коли\. Графік на завтра ДТЕК ще не опублікував/)
    expect(today).not.toMatch(/На завтра оголошено/)
  })
})

describe('DevicePage', () => {
  test('a way back to the page the station was opened from; the mode is switched in the top menu only', async () => {
    vi.stubGlobal('location', { search: '', hash: '' }) // the station looks for ?demo
    const html = await render(DevicePage, { mode: 'simple', tab: 'station', back: { label: 'Огляд', href: '#' } })
    expect(html).toMatch(/<a class="back" href="#" aria-label="Назад — Огляд"[^>]*>.*Огляд<\/a>/s)
    expect(html).not.toMatch(/aria-label="Шлях"/) // no crumbs: the top menu says where you are
    expect(html).not.toMatch(/Рівень деталізації/)
  })
})

describe('StationCheck', () => {
  const q = { name: 'POWER-0084', soc: 94.9, inW: 451, outW: 0, other: false, answer: () => {} }
  test('asks whether the station picked is the user’s, by the charge on its screen; says why it asks', async () => {
    const t = text(await render(StationCheck, { q }))
    expect(t).toMatch(/Це ваша станція\?/)
    expect(t).toMatch(/однакове ім’я POWER-0084/)
    expect(t).toMatch(/95 % · отримує 451 W · віддає 0 W/)
    expect(t).toMatch(/Так, це моя.*Ні, інша/)
    expect(text(await render(StationCheck, { q: { ...q, other: true } }))).toMatch(/не та POWER-0084 ?, що підключалась тут раніше/)
  })
})

describe('HomeBar', () => {
  test('one «Деталі» chip, pressed in the detailed view; the theme button opens the look’s panel', async () => {
    vi.stubGlobal('location', { search: '', hash: '' })
    const chip = /<button type="button" class="chip" aria-pressed="(\w+)"/
    expect((await render(HomeBar, { mode: 'simple', page: 'home' })).match(chip)?.[1]).toBe('false')
    const detail = await render(HomeBar, { mode: 'detail', page: 'home' })
    expect(detail.match(chip)?.[1]).toBe('true')
    expect(text(detail)).toMatch(/Деталі/)
    expect(detail).toMatch(/<button[^>]*aria-label="Тема"[^>]*popovertarget="look"/)
    expect(detail).not.toMatch(/<div id="look"/) // it is App's: a change of the skin swaps the bar, the panel stays
    expect(await render(HomeBar, { mode: 'simple', page: 'device' })).toMatch(/href="#devices" aria-current="page"/) // a station is among the devices
  })
})

test('the page’s first heading is its content’s own, where a change of the page puts the focus: the panel of the theme is after it, once', async () => {
  vi.stubGlobal('location', { hash: '#rooms', pathname: '/', search: '' })
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} })
  vi.stubGlobal('history', { replaceState: () => {} })
  vi.stubGlobal('window', { addEventListener: () => {} })
  vi.doMock('../devices/core/tabTitle', () => ({ watchTitle: () => {} })) // it needs a document
  try {
    const { default: App } = await import('../App.vue')
    for (const skin of ['classic', 'halcyon'] as const) {
      look.value = { ...DEFAULT_LOOK, skin }
      const html = await render(App, {})
      expect(html.match(/<h[12][^>]*>(.*?)<\/h[12]>/s)?.[1]).toBe('Кімнати')
      expect(html.match(/id="look"/g)).toHaveLength(1)
    }
  } finally {
    look.value = CLASSIC
    vi.unstubAllGlobals()
  }
})

describe('HalcyonBar', () => {
  const bar = (props: Record<string, unknown>) => render(HalcyonBar, { mode: 'simple', page: 'home', ...props })
  const links = (html: string, nav: string) => [...(html.match(new RegExp(`<nav[^>]*aria-label="${nav}".*?</nav>`, 's'))?.[0] ?? '').matchAll(/<a([^>]*)>(.*?)<\/a>/gs)]

  test('the rail links every section by its whole name and marks the one shown; a station is among the devices', async () => {
    const rail = links(await bar({ page: 'energy' }), 'Розділи')
    expect(rail.map(([, a]) => a.match(/href="([^"]*)"/)?.[1])).toEqual(['#', '#energy', '#devices', '#rooms', '#site'])
    expect(rail.map(([, a]) => a.match(/aria-label="([^"]*)"/)?.[1])).toEqual(['Огляд', 'Енергія', 'Пристрої', 'Кімнати', 'Налаштування'])
    expect(rail.map(([, a]) => /aria-current="page"/.test(a))).toEqual([false, true, false, false, false])
    expect(links(await bar({ page: 'device' }), 'Розділи').map(([, a]) => /aria-current="page"/.test(a))).toEqual([false, false, true, false, false])
  })

  test('the pills: Огляд, every station by its name, Енергія, Стіна', async () => {
    const { list, current, select } = useStations()
    const one = (id: string) => ({ ...useStation(), id: ref<string | null>(id), deviceName: ref<string | null>(id) }) as Station
    const was = current.value
    list.value = [one('POWER-0084'), one('POWER-0099')]
    select(list.value[1])
    try {
      const pills = links(await bar({ page: 'device' }), 'Швидкий перехід')
      expect(pills.map(([, , t]) => text(t).trim())).toEqual(['Огляд', 'POWER-0084', 'POWER-0099', 'Енергія', 'Стіна'])
      expect(pills.map(([, a]) => /aria-current="page"/.test(a))).toEqual([false, false, true, false, false])
      expect(links(await bar({}), 'Швидкий перехід').map(([, a]) => /aria-current="page"/.test(a))).toEqual([true, false, false, false, false])
    } finally {
      list.value = []
      select(was)
    }
    // No station yet: no pill for the one that is not there.
    expect(links(await bar({}), 'Швидкий перехід').map(([, , t]) => text(t).trim())).toEqual(['Огляд', 'Енергія', 'Стіна'])
  })

  test('the pencil only where the layout can be changed; «Деталі» says its state; the theme’s panel is there', async () => {
    const html = await bar({ mode: 'detail', editable: 'home' })
    expect(html).toMatch(/<button[^>]*aria-label="Змінити розкладку"/)
    expect(html).toMatch(/<button[^>]*aria-label="Деталі"[^>]*aria-pressed="true"/)
    expect(html).toMatch(/<button[^>]*aria-label="Тема"[^>]*popovertarget="look"/)
    expect(html).not.toMatch(/<div id="look"/)
    const plain = await bar({ editable: null })
    expect(plain).not.toMatch(/Змінити розкладку/)
    expect(plain).toMatch(/<button[^>]*aria-label="Деталі"[^>]*aria-pressed="false"/)
  })
})

describe('Halcyon’s «Огляд»', () => {
  // On line, on battery since 13:00, every minute recorded; what the station spends itself is known from the samples.
  const from = new Date(2026, 11, 24, 13, 0).getTime()
  const station = () =>
    ({
      ...useStation(),
      status: ref(status({ soc: 41, outTotal: 200, minutesLeft: 146 })), settings: ref(settings), state: ref('connected'), live: ref(true), lastUpdate: ref(Date.now()), id: ref('POWER-0084'), deviceName: ref('POWER-0084'),
      history: ref(Array.from({ length: 139 }, (_, i) => ({ t: from + i * 60_000, soc: 68 - i * 0.2, inW: 0, outW: 200, grid: false }))),
      driver: { id: 'card-test', model: 'FOSSiBOT F2400', capacityWh: 2048, acOn: () => true, chargeSteps: [300, 500, 700, 900, 1100] },
    }) as unknown as Station
  const off = (...hours: [number, number][]) => Array.from({ length: 48 }, (_, i) => !hours.some(([a, b]) => i / 2 >= a && i / 2 < b))
  // At 15:19 in the queue 14.1: an outage 13–17 now, 00–02 tomorrow.
  async function show(c: Component, props: Record<string, unknown>, st?: Station | Station[], days: Record<string, boolean[]> = { '2026-12-24': off([13, 17]), '2026-12-25': off([0, 2]) }, state: 'ok' | 'emergency' = 'ok') {
    vi.useFakeTimers({ now: new Date(2026, 11, 24, 15, 19).getTime() })
    const { list, current, select } = useStations()
    const was = current.value
    const sch = useSchedule()
    sch.queue.value = '14.1'
    await nextTick() // the queue's watcher empties the days first
    sch.days.value = days
    sch.state.value = state
    ownSamples('card-test', true).value = Array(10).fill(45)
    if (st) {
      list.value = [st].flat()
      select(list.value[0])
    }
    try {
      return await render(c, props)
    } finally {
      list.value = []
      select(was)
      ownSamples('card-test', true).value = []
      sch.queue.value = ''
      await nextTick()
      vi.useRealTimers()
    }
  }

  /** Each bar: what kind it is, and what it says under the mouse. */
  const barsOf = (html: string) => [...html.matchAll(/<i class="([^"]*\bbar\b[^"]*)"[^>]*title="([^"]*)"/g)].map((m) => [m[1].split(' ').sort().join(' '), m[2]])

  test('the banner as the hero, the three numbers, and the next outage with what it needs', async () => {
    const t = text(await show(HalcyonNow, { mode: 'simple' }, station()))
    expect(t).toMatch(/Четвер, 24 грудня · 15:19/)
    expect(t).toMatch(/Світла немає 2 год 19 хв Дім працює від станції\. Заряду вистачить приблизно на 2 год 26 хв — до 17:45\. За графіком світло повернеться ~17:00\./)
    expect(t).toMatch(/Наступне відключення Завтра 00:00–02:00 треба ≥ \d+ %, буде ≈ \d+ %/)
    expect(t).toMatch(/41 % Заряд 200 W Споживання 0 W Сонце/)
    expect(t).not.toMatch(/рег\./)
    expect(text(await show(HalcyonNow, { mode: 'detail' }, station()))).toMatch(/41 % Заряд 0,84 з 2,05 kWh · рег\. 56/)
  })
  test('the room: lit by the grid or only by what the station feeds, each with its watts; the curtains drawn while no station is on line', async () => {
    const at = async (s: Partial<Status>, over: object = {}) => show(HalcyonNow, { mode: 'simple' }, Object.assign(station(), { status: ref(status({ soc: 41, minutesLeft: 146, ...s })) }, over))
    const off = { usb: false, dc: false, ac: false, light: false }
    const dark = await at({ outTotal: 52, gridHz: 0, acOutW: 17, usbC: [34, 0, 0, 0], lampW: 1, outputs: { ...off, usb: true, ac: true, light: true } })
    expect(dark).toMatch(/aria-label="Від станції живляться: USB 34 W, розетки 17 W, лампа 1 W"/)
    expect(dark).toMatch(/class="room evening[ "]/) // 15:19 at the end of December
    expect(dark).not.toMatch(/class="room[^"]*power/)
    expect(await at({ outTotal: 0, gridHz: 0, acOutW: 0, usbC: [0, 0, 0, 0], outputs: { ...off, ac: true } })).toMatch(/aria-label="Станція зараз нічого не живить"/) // on, and nothing in it
    expect(await at({ gridHz: 50, acIn: 400, inTotal: 400, minutesToFull: 60 })).toMatch(/class="room[^"]*power/)
    const unseen = await at({}, { state: ref('idle'), live: ref(false) }) // is there power, nobody sees
    expect(unseen).toMatch(/class="room evening unseen/)
    expect(unseen).toMatch(/class="curtain"/)
    expect(unseen).toMatch(/class="st asleep"/)
    expect(unseen).not.toMatch(/живляться|живить|class="bulb"/)
    const blank = await at({}, { status: ref(null), state: ref('idle'), live: ref(false), id: ref(null), deviceName: ref(null), history: ref([]) })
    expect(blank).toMatch(/class="curtain"/)
    expect(blank).not.toMatch(/class="st /) // no station yet: none in the room
  })
  test('no station yet: the banner alone, dashes for the numbers, no next outage', async () => {
    const blank = Object.assign(station(), { status: ref(null), state: ref('idle'), live: ref(false), id: ref(null), deviceName: ref(null), history: ref([]) })
    const t = text(await show(HalcyonNow, { mode: 'simple' }, blank))
    expect(t).toMatch(/Станцій ще немає Додайте станцію/)
    expect(t).toMatch(/— Заряд — Споживання — Сонце/)
    expect(t).not.toMatch(/Наступне відключення/)
  })
  test('the schedule with no choice is the site’s own card, as on the wall', async () => {
    const st = station()
    expect(text(await show(ScheduleBlock, { stations: [st], askQueue: true }, st))).toBe(text(await show(ScheduleCard, { stations: [st], askQueue: true }, st)))
    expect(text(await show(BLOCKS.schedule.component, BLOCKS.schedule.props!({ mode: 'simple', stations: [st] }), st))).toMatch(/Світло і заряд по годинах · черга 14\.1/)
  })
  test('the compact card: the state now, the charge until the light is back, a bar an hour', async () => {
    const st = station()
    const html = await show(ScheduleBlock, { show: 'bars', size: 'compact', stations: [st] }, st)
    const t = text(html)
    expect(t).toMatch(/Світло по годинах черга 14\.1/)
    expect(t).toMatch(/Без світла до 17:00 41 % → ≈ \d+ % ✓/)
    expect(t).toMatch(/00 .*06 .*12 .*18/)
    const bars = barsOf(html)
    expect(bars).toHaveLength(24)
    expect(bars[2]).toEqual(['bar none', '02:00 — світло є, немає даних про заряд'])
    expect(bars[13]).toEqual(['bar off', '13:00 — без світла, 68 %'])
    expect(bars[16]).toEqual(['bar fore off', expect.stringMatching(/^16:00 — без світла, ≈ \d+ %$/)])
    expect(html).toMatch(/class="limit" style="bottom:10%/)
    expect(html).toMatch(/class="now" style="left:63\.8/) // 15:19 of the 24 hours
  })
  describe('a calm day: a picture over the chart', () => {
    const lit = () => ({ ...station(), status: ref(status({ soc: 90, gridHz: 50, acIn: 200, inTotal: 200, outTotal: 200 })) }) as unknown as Station
    const calm = { show: 'bars', size: 'compact', calm: 'house' }
    const clear = { '2026-12-24': off(), '2026-12-25': off([8, 12]) }
    const picture = (html: string) => /<svg[^>]*class="[^"]*\bscene\b[^>]*>/.exec(html)?.[0]
    test('says till when the light is and what of tomorrow, the chart is a button away', async () => {
      const html = await show(ScheduleBlock, { ...calm, stations: [lit()] }, lit(), clear)
      expect(text(html)).toMatch(/черга 14\.1.* Світло є до кінця дня .*Завтра без світла 08:00–12:00 Графік /)
      expect(picture(html)).toMatch(/role="img" aria-label="Світло є до кінця дня\. Завтра без світла 08:00–12:00"/)
      expect(barsOf(html)).toHaveLength(24) // under the picture, to turn into
    })
    test('tomorrow’s outage under the picture is not said again by the advice about it', async () => {
      const low = () => ({ ...lit(), status: ref(status({ soc: 90, gridHz: 50, acIn: 900, inTotal: 900, outTotal: 900 })) }) as unknown as Station
      const said = async (days: Record<string, boolean[]>) => text(await show(ScheduleBlock, { ...calm, stations: [low()] }, low(), days))
      expect(await said(clear)).toMatch(/Завтра без світла 08:00–12:00 Графік Тримайте навантаження/)
      expect(await said({ ...clear, '2026-12-25': off([8, 12], [16, 20]) })).toMatch(/Графік Завтра 08:00–12:00 — тримайте навантаження/)
    })
    test('with outages ahead: the chart, and nothing of the calm', async () => {
      const html = await show(ScheduleBlock, { ...calm, stations: [station()] }, station())
      expect(text(html)).toMatch(/Без світла до 17:00/)
      expect(text(html)).not.toMatch(/до кінця дня|Графік /)
      expect(picture(html)).toMatch(/aria-hidden="true"/)
    })
    test('emergency outages are declared: no calm', async () => {
      expect(text(await show(ScheduleBlock, { ...calm, stations: [lit()] }, lit(), { '2026-12-24': off() }, 'emergency'))).not.toMatch(/до кінця дня/)
    })
    test('without a picture the card is as it was', async () => {
      const was = await show(ScheduleBlock, { show: 'bars', size: 'compact', stations: [lit()] }, lit(), clear)
      expect(picture(was)).toBeUndefined()
      expect(text(was)).toMatch(/Світло є до завтра 08:00/)
      expect(await show(ScheduleBlock, { ...calm, calm: 'none', stations: [lit()] }, lit(), clear)).toBe(was)
    })
    test('a show that says the state itself has it said when the picture is over it', async () => {
      expect(text(await show(ScheduleBlock, { ...calm, show: 'dial', stations: [lit()] }, lit(), clear))).toMatch(/Світло є до кінця дня/)
    })
    test('in the site’s own card too', async () => {
      const html = await show(ScheduleBlock, { show: 'rows', size: 'full', calm: 'cat', stations: [lit()] }, lit(), clear)
      expect(picture(html)).toBeDefined()
      expect(text(html)).toMatch(/Завтра без світла 08:00–12:00 Графік /)
    })
    test('light by the schedule that the station does not see: since when', async () => {
      const days = { '2026-12-24': off([11, 15]) }
      expect(text(await show(ScheduleBlock, { ...calm, stations: [station()] }, station(), days))).toMatch(/За графіком світло є з 15:00, станція його не бачить\. Причина й час/)
      expect(text(await show(ScheduleBlock, { ...calm, stations: [station()] }, station(), { '2026-12-24': off([5, 9]) }))).toMatch(/Поза графіком\. Причина й час/)
    })
  })
  test('no station: the light by the schedule still shows, and how to see the charge', async () => {
    const html = await show(ScheduleBlock, { show: 'bars', size: 'compact', stations: [], askQueue: true })
    expect(text(html)).toMatch(/За графіком без світла до 17:00 .*Підключіть станцію — і тут буде її заряд по годинах\./)
    expect(barsOf(html)[16]).toEqual(['bar fore none off', '16:00 — без світла, заряд не рахую'])
    expect(html).not.toMatch(/class="limit"/)
  })
  test('emergency outages are said also when both days are published, and of no day', async () => {
    const st = station()
    const t = text(await show(ScheduleBlock, { show: 'bars', size: 'compact', stations: [st] }, st, { '2026-12-24': off([13, 17]), '2026-12-25': off() }, 'emergency'))
    expect(t).toMatch(/Оголошено екстрені відключення — графік може не діяти/)
    expect(t).not.toMatch(/[Нн]а завтра/)
  })
  test('what is missing when there is no queue or no schedule', async () => {
    const none = await render(ScheduleBlock, { show: 'bars', size: 'compact', stations: [], askQueue: true })
    expect(text(none)).toMatch(/Вкажіть свою чергу в Налаштуваннях/)
    expect(none).toMatch(/<a href="#site"[^>]*>Налаштуваннях<\/a>/)
    expect(text(await show(ScheduleBlock, { show: 'bars', size: 'compact', stations: [] }, undefined, {}))).toMatch(/черга 14\.1 Завантажую графік…/)
  })
  describe('the wall’s own schedule', () => {
    const wall = BLOCKS.wallSchedule?.component
    test('the day in bars, the outages by name, the charge now, the nearest trouble', async () => {
      const html = await show(wall, {}, station())
      expect(text(html)).toMatch(/^ Світло по годинах · черга 14\.1 Завтра 00:00–02:00 — зарядіть до \d+ % до 00:00 Без світла 13:00–17:00 .*зараз 41 % 00 01 02 /)
      expect(html).toMatch(/data-block="wallSchedule"/)
      const bars = barsOf(html)
      expect(bars).toHaveLength(24)
      expect(bars[2]).toEqual(['bar none', '02:00 — світло є, немає даних про заряд'])
      expect(bars[13]).toEqual(['bar off', '13:00 — без світла, 68 %'])
      expect(bars[16]).toEqual(['bar fore off', expect.stringMatching(/^16:00 — без світла, ≈ \d+ %$/)])
      expect(html).toMatch(/aria-label="Сьогодні по годинах\. Без світла 13:00–17:00\. Заряд: 00:00 — /)
    })
    test('with every station switched off the charge is the one last seen, and it is said when', async () => {
      const t = text(await show(wall, {}, Object.assign(station(), { live: ref(false), state: ref('idle') })))
      expect(t).toMatch(/востаннє 15:18 · 40 %/)
      expect(t).not.toMatch(/зараз/)
    })
    test('nothing wrong ahead: why the charge is not counted, or nothing', async () => {
      expect(text(await show(wall, {}, station(), { '2026-12-24': off([13, 17]), '2026-12-25': off() }))).toMatch(/черга 14\.1 Без світла 13:00–17:00 .*зараз 41 %/)
      expect(text(await show(wall, {}))).toMatch(/черга 14\.1 Підключіть станцію — і тут буде її заряд по годинах\. Без світла 13:00–17:00/)
      expect(text(await show(wall, {}, station(), { '2026-12-24': off([13, 17]) }, 'emergency'))).toMatch(/Оголошено екстрені відключення/)
    })
    test('no queue, no schedule yet, emergency outages: it says why it is empty', async () => {
      const none = await render(wall, {})
      expect(text(none)).toMatch(/^ Світло по годинах Вкажіть свою чергу в Налаштуваннях — тут з’явиться світло по годинах і заряд станції\. $/)
      expect(none).toMatch(/data-block="wallSchedule".*<a href="#site"[^>]*>Налаштуваннях<\/a>/)
      expect(text(await show(wall, {}, undefined, {}))).toMatch(/^ Світло по годинах · черга 14\.1 Завантажую графік… $/)
      expect(text(await show(wall, {}, undefined, {}, 'emergency'))).toMatch(/черга 14\.1 Діють екстрені відключення — графіка зараз немає/)
    })
    test('one of two stations switched off: beside the trouble it is said that its charge is an old one', async () => {
      const old = Object.assign(station(), { live: ref(false), state: ref('idle'), id: ref('POWER-0099'), deviceName: ref('POWER-0099'), history: ref([{ t: new Date(2026, 11, 24, 9, 5).getTime(), soc: 90, inW: 0, outW: 200, grid: true }]) })
      const html = await show(wall, {}, [station(), old])
      expect(html).toMatch(/class="warn"/)
      expect(text(html)).toMatch(/Заряд — яким його бачив сайт: «FOSSiBOT F2400» сьогодні о 09:05\./)
    })
    test('an outage nobody knows the hours of is named in words too, not by its band alone', async () => {
      const html = await show(wall, {}, station(), { '2026-12-23': off([22, 24]), '2026-12-24': off([0, 24]) })
      expect(text(html.match(/<p class="line".*?<\/p>/)?.[0] ?? '')).toMatch(/Без світла/)
    })
    test('placed twice on a wall, each has a heading of its own', async () => {
      const html = await show({ render: () => [h(wall), h(wall)] }, {}, station())
      const ids = [...html.matchAll(/<h2 id="([^"]+)"/g)].map((m) => m[1])
      expect(new Set(ids).size).toBe(2)
      expect([...html.matchAll(/aria-labelledby="([^"]+)"/g)].map((m) => m[1])).toEqual(ids)
    })
  })
  describe('the schedule at every size', () => {
    beforeEach(() => (scheduleFolded.value = false))
    const view = (how: string, size: string, st?: Station, days?: Record<string, boolean[]>) =>
      show(ScheduleBlock, { stations: st ? [st] : [], askQueue: true, show: how, size }, st, days)

    test('normal: the lead, a number over each bar, now, a card an outage; the day’s facts are for full', async () => {
      const t = text(await view('bars', 'normal', station()))
      expect(t).toMatch(/Світло і заряд по годинах · черга 14\.1 .*Змінити чергу/)
      expect(t).toMatch(/Зараз світла немає — за графіком повернеться о 17:00\. Заряду вистачить/)
      expect(t).toMatch(/Без світла 13:00–17:00/)
      expect(t).toMatch(/ 68 \d+ \d+ ≈\d+ ≈\d+ /) // 13:00–15:00 as recorded, 16:00 on ahead
      expect(t).toMatch(/зараз 41 %/)
      expect(t).toMatch(/зараз — до 17:00 потрібно ≥ \d+ % ≈ 41 % ✓/)
      expect(t).toMatch(/завтра 00:00–02:00 потрібно ≥ \d+ %/)
      expect(t).not.toMatch(/Фактично світла не було|немає даних від станції|Сьогодні Завтра/)
    })
    test('full: the facts, the legend and tomorrow too', async () => {
      const t = text(await view('bars', 'full', station()))
      expect(t).toMatch(/Сьогодні Завтра/)
      expect(t).toMatch(/Фактично світла не було: .* даних немає/)
      expect(t).toMatch(/світло за графіком .*без світла за графіком .*прогноз .*межа 10 %/)
      expect(t).toMatch(/станції бачили: світла немає .*немає даних від станції/)
      expect(t).toMatch(/Заряд до зараз — як його записав сайт/)
      expect(text(await view('bars', 'full', station(), { '2026-12-24': off([13, 17]) }))).toMatch(/Графік на завтра ДТЕК ще не опублікував/)
    })
    /** The classes of each cell of a row, in the order of the alphabet. */
    const cellsOf = (html: string, kind: string) => [...html.matchAll(new RegExp(`<i class="([^"]*\\b${kind}\\b[^"]*)"`, 'g'))].map((m) => m[1].split(' ').sort().join(' '))
    test('rows, compact: light, fact and charge an hour, with no numbers but the hours', async () => {
      const html = await view('rows', 'compact', station(), { '2026-12-24': off([13.5, 17]) })
      expect(text(html)).toMatch(/Без світла до 17:00 41 % → ≈ \d+ % ✓ Світло Факт Заряд 00 /)
      expect(cellsOf(html, 'light')).toHaveLength(24)
      expect(cellsOf(html, 'light').slice(12, 15)).toEqual(['light past', 'b light past', 'a b light past']) // from 13:30: half the hour
      expect(cellsOf(html, 'soc').slice(12, 17)).toEqual(['none soc', 'soc', 'soc', 'soc', 'fore soc'])
    })
    test('rows, normal: the charge in numbers, the outages named', async () => {
      const t = text(await view('rows', 'normal', station()))
      expect(t).toMatch(/Без світла 13:00–17:00/)
      expect(t).toMatch(/— 68 \d+ \d+ ≈\d+ ≈\d+ /)
      expect(t).toMatch(/зараз 41 %/)
      expect(t).toMatch(/зараз — до 17:00 потрібно ≥ \d+ %/)
    })
    test('rows in full are the site’s own card', async () => {
      const st = station()
      expect(text(await view('rows', 'full', st))).toBe(text(await show(ScheduleCard, { stations: [st], askQueue: true }, st)))
    })
    test('the strip: 24 hours of light, now, and no percents of its own', async () => {
      const html = await view('strip', 'compact', station(), { '2026-12-24': off([13.5, 17]) })
      expect(cellsOf(html, 'light')).toHaveLength(24)
      expect(cellsOf(html, 'light')[13]).toBe('b light past')
      expect(cellsOf(html, 'bar')).toEqual([])
      expect(html).toMatch(/class="now" style="left:63\.8/)
      expect(text(html)).toMatch(/Без світла до 17:00 41 % → ≈ \d+ % ✓ 00 03 /)
    })
    test('the strip, normal: the outages named, today as it was', async () => {
      const t = text(await view('strip', 'normal', station()))
      expect(t).toMatch(/Без світла 13:00–17:00 .*зараз 41 % 00 01 02 .*факт/)
      expect(t).not.toMatch(/≈\d+ ≈\d+/)
      expect(t).toMatch(/зараз — до 17:00 потрібно ≥ \d+ %/)
    })
    /** Each row of the list: its classes and what it says. */
    const rowsOf = (html: string) => [...html.matchAll(/<li class="([^"]*\brun)"[^>]*>(.*?)<\/li>/gs)].map((m) => [m[1].split(' ').slice(0, -1).sort().join(' '), text(m[2]).trim()])
    test('the list, compact: now with its charge, then the next two', async () => {
      const html = await view('list', 'compact', station())
      expect(text(html)).toMatch(/13:\d\d–17:00 Без світла зараз · 41 % → ≈ \d+ % ✓ 17:00–00:00 Світло 7 год завтра 00:00–02:00 Без світла потрібно ≥ \d+ %/)
      expect(rowsOf(html).map((r) => r[0])).toEqual(['now off', 'on', 'off short'])
      expect(html).toMatch(/style="width:5[78]\./) // 139 of 240 minutes gone
      expect(html).not.toMatch(/class="state"/) // the first row says it
      expect(text(html)).toMatch(/Завтра 00:00–02:00 — зарядіть до/) // what to do about the nearest trouble, as in every show
    })
    test('the list, normal: all that is published, with what to do in its own rows', async () => {
      const html = await view('list', 'normal', station())
      const rows = rowsOf(html)
      expect(rows.map((r) => r[0])).toEqual(['now off', 'on', 'off short', 'on'])
      expect(rows[0][1]).toMatch(/^13:00–17:00 Без світла зараз · 41 % → ≈ \d+ % · ще 1 год 41 хв ✓$/)
      expect(rows[2][1]).toMatch(/^завтра 00:00–02:00 Без світла потрібно ≥ (\d+) %, буде ≈ \d+ % · зарядіть до \1 % до 00:00 .*✗$/)
      expect(rows[3][1]).toBe('завтра з 02:00 Світло щонайменше до кінця завтра')
      expect(html).not.toMatch(/class="needs"/)
    })
    test('the list with only today published says the schedule goes no further', async () => {
      expect(text(await view('list', 'compact', station(), { '2026-12-24': off([13, 17]) }))).toMatch(/з 17:00 Світло далі графіка ще немає/)
    })
    test('the list, full: the chosen day whole, the past dimmed; the outage begins when the stations saw it', async () => {
      const html = await view('list', 'full', station(), { '2026-12-24': off([4, 6], [14, 17], [22, 24]), '2026-12-25': off([0, 2]) })
      expect(rowsOf(html).map((r) => [r[0], r[1].replace(/(год|хв) .*/, '$1')])).toEqual([
        ['on past', '00:00–04:00 Світло за графіком · 4 год'], ['off past', '04:00–06:00 Без світла за графіком · 2 год'], ['on past', '06:00–14:00 Світло за графіком · 8 год'],
        ['now off', expect.stringMatching(/^13:00–17:00 Без світла зараз · /)], ['on', '17:00–22:00 Світло 5 год'], [expect.stringMatching(/^off/), expect.stringMatching(/^22:00–02:00 Без світла потрібно/)],
      ])
      expect(text(html)).not.toMatch(/станції бачили/) // nothing of the fact is drawn, so nothing to name
    })
    /** What a picture gets in full with «Завтра» picked. */
    const tomorrow = (...hours: [number, number][]) => {
      const now = new Date(2026, 11, 24, 15, 19).getTime()
      const f = houseForecast({ '2026-12-24': off([13, 17], [22, 24]), '2026-12-25': off(...hours) }, now, false, [])
      return { day: f.days[1], now, f, limit: null, status: compactStatus(f, now), size: 'full', fact: null, nowTag: 'зараз', offPlan: false }
    }
    test.each(SHOWS.map((s) => s.id))('%s in full: what every outage needs, tomorrow’s too, with today picked', async (s) => {
      const t = text(await view(s, 'full', station()))
      expect(t).toMatch(/завтра 00:00–02:00 .*зарядіть до \d+ % до 00:00/)
      const now = text(await show(ScheduleCard, { stations: [station()], askQueue: true }, station())).match(/зараз — до 17:00 (≥ \d+ %)/)?.[1]
      expect(now).toBeTruthy() // the site's own card says it: so does every show
      expect(t).toContain(now)
    })
    // No outage in the schedule, and the stations see none of the grid since 13:00.
    const clear = { '2026-12-24': off(), '2026-12-25': off() }
    test('light to the end of a published tomorrow is not «no schedule yet»', async () => {
      expect(rowsOf(await view('list', 'compact', station(), { ...clear, '2026-12-24': off([13, 17]) }))[1][1]).toBe('з 17:00 Світло щонайменше до кінця завтра')
    })
    test('an outage off the schedule: nobody knows till when, and tomorrow is not a day without light', async () => {
      expect(rowsOf(await view('list', 'compact', station(), clear)).map((r) => r[1])).toEqual(['з 13:00 Без світла зараз · 41 % · коли повернеться — невідомо'])
      const now = new Date(2026, 11, 24, 15, 19).getTime()
      const f = houseForecast(clear, now, false, [])
      const t = text(await render(ShowDial, { day: f.days[1], now, f, limit: null, status: compactStatus(f, now), size: 'full', fact: null, nowTag: 'зараз', offPlan: true }))
      expect(t).toMatch(/ 18 Завтра коли повернеться світло — невідомо /)
      expect(t).not.toMatch(/24 год/)
    })
    test.each(SHOWS.map((s) => [s.id, s.picture] as const))('%s, tomorrow under an outage off the schedule: not known, not dark', async (id, picture) => {
      const now = new Date(2026, 11, 24, 15, 19).getTime()
      const f = houseForecast({ ...clear, '2026-12-25': off([8, 12]) }, now, false, [])
      const props = { day: f.days[1], now, f, limit: null, status: compactStatus(f, now), size: 'full', fact: null, nowTag: 'зараз', offPlan: true }
      const html = await render(picture, props)
      expect(html).toMatch(/[Нн]евідомо/)
      if (id !== 'list') expect(html.match(/class="[^"]*\bunknown\b/g)?.length).toBeGreaterThan(id === 'line' ? 0 : 7)
      // The outage that is planned stays one.
      expect(text(html)).toMatch(id === 'dial' || id === 'list' ? /завтра 08:00–12:00 Без світла/ : /Без світла 08:00–12:00/)
    })
    /** What a time typed in is kept as: a store of its own a test. */
    const store = (hhmm: string) => {
      const mem = new Map([['smd-return', rememberReturn(hhmm, new Date(2026, 11, 24, 15, 19).getTime())]])
      vi.stubGlobal('localStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => mem.set(k, v) })
      return mem
    }
    const ASK = /поза графіком.*Причина й час.*Обіцяють повернути о/i
    test('an outage off the schedule asks when the light is promised, with DTEK’s page to look it up', async () => {
      const cards = [...SIZES.map((z) => view('bars', z.id, station(), clear)), show(ScheduleCard, { stations: [station()] }, station(), clear)]
      for (const c of cards) {
        const html = await c
        expect(text(html)).toMatch(ASK)
        expect(html).toMatch(/<a href="https:\/\/www\.dtek-dnem\.com\.ua\/ua\/shutdowns" target="_blank" rel="noopener"/)
        expect(html).toMatch(/<input[^>]*type="time"/)
      }
      // An outage with no time to say is named once in the line over a narrow picture, and off the schedule said once in a card.
      const t = text(await view('bars', 'normal', station(), clear))
      expect(t).not.toMatch(/Без світла Без світла/)
      expect(t.match(/поза графіком/g)).toHaveLength(1)
      // Cut a little early, it is still the planned one.
      expect(text(await view('bars', 'compact', station(), { ...clear, '2026-12-24': off([15.5, 19]) }))).not.toMatch(ASK)
      // A planned outage and light have nothing to ask.
      const lit = Object.assign(station(), { status: ref(status({ soc: 62, gridHz: 50, acIn: 0, outTotal: 200 })) })
      expect(text(await view('bars', 'normal', station()))).not.toMatch(ASK)
      expect(text(await view('bars', 'normal', lit, clear))).not.toMatch(ASK)
    })
    test('with the time typed in, the outage ends then and the charge is counted to it', async () => {
      store('18:00')
      const html = await view('bars', 'normal', station(), clear)
      expect(text(html)).toMatch(/Зараз світла немає — обіцяють повернути о 18:00\. Заряду (не )?вистачить:/)
      expect(html).toMatch(/<input[^>]*value="18:00"/)
      expect(text(await view('strip', 'compact', station(), clear))).toMatch(/Без світла до 18:00 41 % → ≈ \d+ %/)
      // Typed in on the station's page in a planned outage: the field is here to change it.
      expect(await view('bars', 'normal', station())).toMatch(/<input[^>]*value="18:00"/)
    })
    test('the light is back: the time typed in for that outage is dropped, not kept for the next', async () => {
      const mem = store('18:00')
      await view('bars', 'normal', station(), clear)
      expect(mem.get('smd-return')).toMatch(/18:00/)
      await view('bars', 'normal', Object.assign(station(), { status: ref(status({ soc: 62, gridHz: 50, acIn: 0, outTotal: 200 })) }), clear)
      expect(mem.get('smd-return')).toBe('')
    })
    test('with no outage to count to, compact still says the charge', async () => {
      for (const s of ['strip', 'dial', 'bars']) expect(text(await view(s, 'compact', station(), clear)), s).toMatch(/Без світла 41 % /)
    })
    test('the light other than the schedule has it: what is drawn is not called the schedule’s', async () => {
      expect(text(await view('bars', 'full', station()))).toMatch(/без світла за графіком/)
      const off1 = text(await view('bars', 'full', station(), clear))
      expect(off1).toMatch(/ світло без світла прогноз| світло без світла /)
      expect(off1).not.toMatch(/без світла за графіком/)
      // The light stayed on through the planned 13–17: the schedule’s outage is not two hours long.
      const lit = Object.assign(station(), { status: ref(status({ soc: 62, gridHz: 50, acIn: 0, outTotal: 200 })) })
      const row = rowsOf(await view('list', 'full', lit)).find((r) => r[0] === 'off past')
      expect(row?.[1]).toBe('з 13:00 Без світла за графіком')
    })
    test('the list, tomorrow: a run begun today says so, one over midnight is in both days', async () => {
      expect(rowsOf(await render(ShowList, tomorrow([0, 2]))).map((r) => r[1])).toEqual(['сьогодні 22:00–02:00 Без світла 4 год', 'завтра з 02:00 Світло щонайменше до кінця завтра'])
    })
    test('a number and its sign stay on one line', async () => {
      expect(await view('list', 'normal', station())).toMatch(/≥\u00a0\d+\u00a0%, буде ≈\u00a0\d+\u00a0%/)
    })
    test('the list with light now: until when, the charge by then, and the mark on the outage it is about', async () => {
      const st = Object.assign(station(), { status: ref(status({ soc: 62, gridHz: 50, acIn: 300, inTotal: 300, outTotal: 200, minutesToFull: 300 })) })
      const rows = rowsOf(await view('list', 'compact', st, { '2026-12-24': off([18, 20]), '2026-12-25': off([0, 2]) }))
      expect(rows[0]).toEqual(['now on', expect.stringMatching(/^00:00–18:00 Світло зараз · 62 % → ≈ \d+ % · ще 2 год 41 хв$/)])
      expect(rows[1][1]).toMatch(/^18:00–20:00 Без світла потрібно ≥ \d+ %, буде ≈ \d+ % ✓$/)
    })
    test('the list with no station on line: by the schedule, how long each lasts', async () => {
      expect(rowsOf(await view('list', 'compact')).map((r) => r[1])).toEqual(['13:00–17:00 Без світла зараз за графіком · ще 1 год 41 хв', '17:00–00:00 Світло 7 год', 'завтра 00:00–02:00 Без світла 2 год'])
    })
    test('the line, normal: the charge then, the outages named, now', async () => {
      const html = await view('line', 'normal', station())
      const t = text(html)
      expect(t).toMatch(/≈ \d+ % о 17:00/)
      expect(t).toMatch(/Без світла 13:00–17:00/)
      expect(t).toMatch(/зараз 41 %/)
      expect(t).toMatch(/завтра 00:00–02:00 потрібно ≥/) // the frame's cards
      expect(html).toMatch(/<path class="[^"]*\bpast\b/)
      expect(html).toMatch(/<path class="[^"]*\bahead\b/)
      const compact = await view('line', 'compact', station())
      expect(compact).toMatch(/<path class="[^"]*\bahead\b/)
      expect(text(compact)).not.toMatch(/ о 17:00/)
    })
    test('outages too close to name each over its band are named in the line above, at any width', async () => {
      const near = async (...hours: [number, number][]) => /class="[^"]*\bnear\b/.test(await view('strip', 'normal', station(), { '2026-12-24': off(...hours) }))
      expect(await near([1, 4], [13, 17])).toBe(false)
      expect(await near([1.5, 2], [4, 5], [13, 17])).toBe(true) // the first title would run into the second
      expect(await near([13, 17], [19, 20.5], [22.5, 24])).toBe(true) // the last one ends with the day: it takes more
      expect(await near([13, 17], [22.5, 24])).toBe(false)
    })
    test('the line that climbs once the light is back: its number beside the dot, not over it', async () => {
      const before = Array.from({ length: 30 }, (_, i) => ({ t: from - (30 - i) * 60_000, soc: 68, inW: 300, outW: 200, grid: true })) // in the socket until the outage
      const st = station()
      const charged = Object.assign(station(), { history: ref([...before, ...st.history.value]), settings: ref({ ...settings, acChargeW: 900 }) })
      expect(await view('line', 'normal', charged)).toMatch(/class="[^"]*\bclimbs\b/)
      expect(await view('line', 'normal', st)).not.toMatch(/\bclimbs\b/)
    })
    test('the line, full: a legend of what it draws', async () => {
      const t = text(await view('line', 'full', station()))
      expect(t).toMatch(/заряд прогноз без світла за графіком межа 10 % /)
      expect(t).not.toMatch(/немає даних про заряд/) // a broken line needs no name
    })
    /** The half hours of the dial's outer ring, by their classes. */
    const halvesOf = (html: string) => [...html.matchAll(/<path class="([^"]*\bhalf)"/g)].map((m) => m[1].split(' ').slice(0, -1).sort().join(' '))
    test('the dial: sectors by the half hour, the hand at now', async () => {
      const html = await view('dial', 'compact', station(), { '2026-12-24': off([13.5, 17.5]) })
      const halves = halvesOf(html)
      expect(halves).toHaveLength(48)
      expect(halves.flatMap((c, i) => (c.includes('off') ? [i / 2] : []))).toEqual([13.5, 14, 14.5, 15, 15.5, 16, 16.5, 17])
      expect(halves.lastIndexOf('off past')).toBe(29) // 14:30–15:00 is the last gone
      expect(html).toMatch(/transform:rotate\(229\.75deg\)/)
      expect(text(html)).toMatch(/зараз 15:19/)
    })
    test('the dial, compact: the state beside it once', async () => {
      const html = await view('dial', 'compact', station())
      expect(text(html).match(/Без світла до 17:00 41 % → ≈ \d+ % ✓/g)).toHaveLength(1)
      expect(html).not.toMatch(/class="state"|<li[ >]/)
    })
    test('the dial, normal: the list beside it', async () => {
      const html = await view('dial', 'normal', station())
      expect(text(html)).toMatch(/ 00 06 12 18 Без світла до 17:00 41 % · вистачить ✓/)
      expect(rowsOf(html)).toHaveLength(4)
      expect(text(html)).toMatch(/завтра 00:00–02:00 Без світла потрібно ≥/)
      expect(html).not.toMatch(/class="needs"/)
      const low = Object.assign(station(), { status: ref(status({ soc: 15, outTotal: 200, minutesLeft: 30 })) })
      expect(text(await view('dial', 'normal', low))).toMatch(/ до 17:00 15 % · замало ✗ /)
    })
    test('the dial of tomorrow: no hand, no ring of what was, how long without light', async () => {
      const html = await render(ShowDial, tomorrow([0, 2], [6, 8.5]))
      expect(text(html)).toMatch(/ 18 Завтра 4 год 30 хв без світла /)
      expect(halvesOf(html)).not.toContain('past')
      expect(html).not.toMatch(/rotate\(|class="[^"]*\bfact\b/)
      expect(text(await render(ShowDial, tomorrow()))).toMatch(/ 18 Завтра без відключень /)
    })
    test('folded: the title and the state, whatever the size; compact does not fold', async () => {
      scheduleFolded.value = true
      expect(text(await view('bars', 'full', station()))).toMatch(/черга 14\.1 Без світла до 17:00 41 % → ≈ \d+ % ✓\s*$/)
      const compact = await view('bars', 'compact', station())
      expect(text(compact)).toMatch(/00 .*06/)
      expect(compact).not.toMatch(/Розгорнути|Згорнути/)
    })
    test('no queue yet: the field for it, in the card itself', async () => {
      const html = await render(ScheduleBlock, { stations: [], askQueue: true, show: 'bars', size: 'normal' })
      expect(text(html)).toMatch(/Графік відключень ДТЕК Вкажіть свою чергу .*Показати графік/)
      expect(await render(ScheduleBlock, { stations: [], show: 'bars', size: 'normal' })).not.toMatch(/Графік/)
    })
    test('emergency outages are said at every size', async () => {
      for (const z of ['compact', 'normal', 'full'])
        expect(text(await show(ScheduleBlock, { stations: [], askQueue: true, show: 'bars', size: z }, undefined, { '2026-12-24': off([13, 17]) }, 'emergency')), z).toMatch(/Оголошено екстрені відключення/)
    })
    test.each(SHOWS.flatMap((s) => SIZES.map((z) => [s.id, z.id])))('%s · %s without a station: the light, and why there is no charge', async (s, z) => {
      const html = await view(s, z)
      expect(html).not.toMatch(/NaN|null|undefined/)
      expect(text(html)).toMatch(/Підключіть станцію — і тут буде її заряд по годинах\./)
    })
  })
  // The second one, not named by the user either: charging through the cloud, another device holds its Bluetooth.
  const second = () =>
    Object.assign(station(), {
      id: ref('POWER-0099'), deviceName: ref('POWER-0099'), state: ref('idle'),
      status: ref(status({ soc: 78, gridHz: 50, acIn: 400, inTotal: 400, outTotal: 50, minutesToFull: 190 })),
    })

  test('a tile per station: what it runs on, the charge and the power, for how long and by what link; «Додати станцію»', async () => {
    const html = await show(HalcyonDevices, { mode: 'simple' }, [station(), second()])
    const tiles = [...html.matchAll(/<a class="([^"]*)"[^>]* href="([^"]*)"[^>]*>(.*?)<\/a>/gs)].map((m) => [m[1].split(' ').sort().join(' '), m[2], text(m[3]).trim()])
    expect(tiles).toEqual([
      ['calm discharging sea tile', '#station', '41 % Заряд 200 W Вихід POWER-0084 Від батареї вистачить до 17:45 · Bluetooth'],
      ['charging happy sea tile', '#station', '78 % Заряд +400 W Вхід POWER-0099 Заряджається повна о 18:29 · з хмари'],
    ])
    expect([...html.matchAll(/<a class="[^>]*--level:(\d+)/g)].map((m) => m[1])).toEqual(['41', '78']) // the water is the charge
    expect(text(html)).toMatch(/Станції і пристрої 2 з 2 на зв’язку/)
    expect(text(html)).toMatch(/Додати станцію виберіть її у списку Bluetooth/)
    expect(text(html)).not.toMatch(/Home Assistant|Мережа/)
    expect(text(await show(HalcyonDevices, { mode: 'detail' }, station()))).toMatch(/Вхід 0 W Вихід 200 W Мережа немає bluetooth: POWER-0084/)
  })
  test('a station that wants a look says so on its tile, with the limit in the water; one off line sleeps, nothing of it lit', async () => {
    const low = Object.assign(station(), { status: ref(status({ soc: 12, floor: 10, outTotal: 200, minutesLeft: 12 })) })
    const gone = Object.assign(second(), { live: ref(false), lastUpdate: ref(null) })
    const html = await show(HalcyonDevices, { mode: 'simple' }, [low, gone])
    expect(text(html)).toMatch(/1 з 2 на зв’язку .*поріг 10 % 12 % Заряд .*Потребує уваги/)
    const [first, last] = [...html.matchAll(/<a class="([^"]*)"[^>]*>(.*?)<\/a>/gs)]
    expect(first[1]).toMatch(/worried/)
    expect(last[1]).toMatch(/asleep/)
    expect(last[2]).not.toMatch(/class="[^"]*\bon\b/)
  })
  test('no station yet: only the tile to add one', async () => {
    const blank = Object.assign(station(), { status: ref(null), state: ref('idle'), live: ref(false), id: ref(null), deviceName: ref(null), history: ref([]) })
    expect(text(await show(HalcyonDevices, { mode: 'simple' }, blank)).trim()).toBe('Станції і пристрої + Додати станцію виберіть її у списку Bluetooth')
  })

  test('the week: what the station gave in seven days, a bar a day, and the day picked in figures', async () => {
    const st = station()
    const html = await show({ render: () => h(StationScope, { station: st }, () => h(HalcyonEnergyWeek)) }, {}, st)
    const t = text(html)
    expect(t).toMatch(/Енергія за 7 днів 0,46 kWh віддала станція 200 W зараз/) // 139 min at 200 W
    const bars = [...html.matchAll(/<button([^>]*)>(.*?)<\/button>/gs)].map(([, a, x]) => [text(x).trim(), /aria-pressed="true"/.test(a), /\bnone\b/.test(a)])
    expect(bars.map((b) => b[0])).toEqual(['— Пт', '— Сб', '— Нд', '— Пн', '— Вт', '— Ср', '0,5 Чт'])
    expect(bars.map((b) => b[1])).toEqual([false, false, false, false, false, false, true])
    expect(bars.map((b) => b[2])).toEqual([true, true, true, true, true, true, false])
    expect(t).toMatch(/Сьогодні записано 2 год 19 хв Віддала станція 0,46 kWh Прийняла 0,00 kWh Без світла 2 год 19 хв/)
  })

  // Switched off since 11:40 yesterday, after an outage of an hour: the site keeps the charge it saw then.
  const gone = () => {
    const t0 = new Date(2026, 11, 23, 9, 0).getTime()
    const soc = (i: number) => (i < 60 ? 80 : i < 120 ? 80 - (i - 60) * 0.2 : 68)
    return Object.assign(station(), {
      status: ref(null), state: ref('idle'), live: ref(false), lastUpdate: ref(null),
      history: ref(Array.from({ length: 161 }, (_, i) => ({ t: t0 + i * 60_000, soc: soc(i), inW: 0, outW: 200, grid: i < 60 || i >= 120 }))),
    }) as unknown as Station
  }
  test('with the station switched off the charge is said to be the one last seen, not of now', async () => {
    const days = { '2026-12-24': off([18, 20]), '2026-12-25': off([0, 2]) }
    const card = text(await show(ScheduleBlock, { show: 'bars', size: 'compact', stations: [gone()] }, gone(), days))
    expect(card).toMatch(/68 % → ≈ \d+ %/)
    expect(card).toMatch(/Заряд — яким сайт бачив станцію вчора о 11:40\./)
    const hero = text(await show(HalcyonNow, { mode: 'simple' }, gone(), days))
    expect(hero).toMatch(/Наступне відключення .*буде ≈ \d+ %.*Заряд — яким сайт бачив станцію вчора о 11:40\./)
    expect(text(await show(HalcyonNow, { mode: 'simple' }, station()))).not.toMatch(/яким сайт бачив/)
  })

  test('the dial with old data: when they are from, and no «до 17:45» that reads as today', async () => {
    const old = Object.assign(station(), { live: ref(false), state: ref('idle'), lastUpdate: ref(new Date(2026, 11, 21, 15, 19).getTime()) })
    const t = text(await show({ render: () => h(StationScope, { station: old }, () => h(BatteryDial)) }, {}, old))
    expect(t).toMatch(/Немає зв’язку 41 % 0,84/)
    expect(t).not.toMatch(/до 17:45/)
    expect(t).toMatch(/це дані, отримані 21 грудня о 15:19\./)
  })

  test('emergency outages are said also when today’s charge falls short', async () => {
    const low = Object.assign(station(), { status: ref(status({ soc: 15, outTotal: 200, minutesLeft: 30 })) })
    const t = text(await show(ScheduleBlock, { show: 'bars', size: 'compact', stations: [low] }, low, { '2026-12-24': off([13, 17]) }, 'emergency'))
    expect(t).toMatch(/Зараз до 17:00 — /)
    expect(t).toMatch(/Оголошено екстрені відключення/)
  })

  test('a week with nothing recorded has no total, not a zero', async () => {
    const st = Object.assign(station(), { history: ref([]) })
    expect(text(await show({ render: () => h(StationScope, { station: st }, () => h(HalcyonEnergyWeek)) }, {}, st))).toMatch(/за 7 днів — віддала станція/)
  })

  test('the new visitor sees no cards of a station there is not', async () => {
    look.value = { ...DEFAULT_LOOK, skin: 'halcyon' }
    try {
      const blank = Object.assign(station(), { status: ref(null), state: ref('idle'), live: ref(false), id: ref(null), deviceName: ref(null), history: ref([]) })
      const t = text(await show(HomeView, { mode: 'simple' }, blank))
      expect(t).toMatch(/Станцій ще немає/)
      expect(t).toMatch(/Додати станцію/)
      expect(t).not.toMatch(/немає даних|за 7 днів/)
    } finally {
      look.value = CLASSIC
    }
  })

  test('what wants a look, and under it only what the site knows of itself', async () => {
    const low = Object.assign(station(), { status: ref(status({ soc: 12, outTotal: 200, minutesLeft: 12 })) })
    cloud.state.value = 'on'
    cloud.synced.value = new Date(2026, 11, 24, 15, 15).getTime()
    try {
      const html = await show(HalcyonAttention, {}, low)
      const t = text(html)
      expect(t).toMatch(/Потрібна увага Станція .* Відкрити/)
      expect(html).toMatch(/<a[^>]*href="#station"[^>]*>Відкрити<\/a>/)
      expect(t).toMatch(/Bluetooth на зв’язку Хмара синхронізовано о 15:15 Telegram не налаштовано/)
      expect(t).not.toMatch(/Резервна копія/)
      // The charge will not last tomorrow's outage: the card beside says so, this one cannot say «Усе гаразд».
      expect(text(await show(HalcyonAttention, {}, station()))).toMatch(/^\s*Потрібна увага Заряду не вистачить: завтра 00:00–02:00 Зарядіть до \d+ % до 00:00/)
      // Not everything answers: «Усе гаразд» would be said of what nobody sees.
      expect(text(await show(HalcyonAttention, {}, [Object.assign(station(), { status: ref(status({ soc: 90, gridHz: 50 })) }), Object.assign(second(), { live: ref(false) })], {}))).toMatch(/^\s*Зв’язок Станції 1 з 2 на зв’язку/)
      cloud.state.value = 'error'
      expect(text(await show(HalcyonAttention, {}, station(), {}))).toMatch(/^\s*Зв’язок .*Хмара не синхронізується/)
      cloud.state.value = 'off' // built without the cloud's keys: no row to promise one
      const calm = text(await show(HalcyonAttention, {}, station(), {}))
      expect(calm).toMatch(/Усе гаразд/)
      expect(calm).not.toMatch(/Хмара|Відкрити/)
    } finally {
      cloud.state.value = 'off'
      cloud.synced.value = null
    }
  })

  test('laid out by default as in the mockup: the hero with the schedule and the scenarios, then the rest', async () => {
    look.value = { ...DEFAULT_LOOK, skin: 'halcyon' }
    try {
      const t = text(await show(HomeView, { mode: 'simple' }, station()))
      const order = [/Четвер, 24 грудня/, /Світло по годинах/, /Сценарії/, /Станції і пристрої/, /Батарея/, /Енергія/, /Усе гаразд|Потрібна увага/].map((re) => t.search(re))
      expect(order.every((i) => i >= 0)).toBe(true)
      expect(order).toEqual([...order].sort((a, b) => a - b))
    } finally {
      look.value = CLASSIC
    }
    expect(SKINS.halcyon.defaults.home?.map((p) => [p.block, p.width])).toEqual([
      ['now', 8], ['schedule', 4], ['scenarios', 4], ['devices', 8], ['battery', 4], ['energyWeek', 8], ['attention', 4],
    ])
    // Each holds the width it is given there.
    for (const p of SKINS.halcyon.defaults.home!) expect(blockView(SKINS.halcyon, p.block)!.widths, p.block).toContain(p.width)
  })

  describe('the station’s page', () => {
    // station() reads the clock before show() sets it, so the time of the reading is given.
    const heard = (o: Record<string, unknown> = {}) => Object.assign(station(), { lastUpdate: ref(new Date(2026, 11, 24, 15, 19).getTime()) }, o)
    const page = (props: Record<string, unknown> = {}, st = heard()) => {
      vi.stubGlobal('location', { search: '', hash: '' }) // the station looks for ?demo
      vi.stubGlobal('window', { setInterval: () => 0 }) // the chart ticks from its setup
      return show(DevicePage, { mode: 'detail', tab: 'control', back: { label: 'Огляд', href: '#' }, ...props }, st)
    }
    beforeEach(() => void (look.value = { ...DEFAULT_LOOK, skin: 'halcyon' }))

    test('its header: what it runs on, what it is, when updated; the tabs as pills, the locked one last', async () => {
      const html = await page()
      expect(text(html)).toMatch(/FOSSiBOT F2400 Працює від батареї 2,05 kWh · Bluetooth POWER-0084 · лише читання оновлено щойно/)
      expect(text(await page({ mode: 'simple' }))).toMatch(/2,05 kWh · Bluetooth · лише читання/)
      expect(html).not.toMatch(/class="back"/) // the pills over the page lead everywhere
      const tabs = (h: string) => text(h.match(/<nav[^>]*aria-label="Розділи пристрою".*?<\/nav>/s)![0]).trim()
      expect(tabs(html)).toMatch(/^Огляд Історія Налаштування Показники · \d+ Діагностика Керування$/)
      expect(tabs(await page({ mode: 'simple' }))).toBe('Огляд Історія Налаштування Керування')
      expect(html.match(/aria-current="page"[^>]*>([^<]*)/)?.[1].trim()).toBe('Керування')
    })
    test('its header says why the station wants a look, and does not call the cloud Bluetooth', async () => {
      const low = text(await page({}, heard({ status: ref(status({ soc: 15, outTotal: 200, minutesLeft: 50 })) })))
      expect(low).toMatch(/Потребує уваги .*Сяде менш ніж за годину/)
      const cloud = text(await page({}, heard({ source: ref('cloud') })))
      expect(cloud).toMatch(/2,05 kWh · POWER-0084 · лише читання з хмари · оновлено о 15:19/)
      const lost = text(await page({}, heard({ state: ref('reconnecting'), live: ref(false) })))
      expect(lost).toMatch(/Немає зв’язку .*Дані менш ніж хвилину тому/)
      expect(lost).not.toMatch(/оновлено/)
    })
    test('its icon: a ring of the charge, and what the station does cut out of it; off line neither', async () => {
      const icon = async (o: Record<string, unknown> = {}) => (await page({}, heard(o))).match(/<header[^>]*class="sthead"[^]*?<\/svg>/)![0]
      const at = (s: Partial<Status>) => icon({ status: ref(status({ soc: 41, outTotal: 200, minutesLeft: 146, ...s })) })
      const arc = (svg: string) => svg.match(/stroke-dasharray="([\d.]+) 100"/)?.[1]
      const runs = await at({})
      expect(runs).toMatch(/data-level="ok"/)
      expect(runs).toMatch(/role="img" aria-label="Заряд 41 %"/)
      expect(arc(runs)).toBe('39.4')
      expect(runs).toMatch(/class="cut bolt"/)
      expect(arc(await at({ soc: 100 }))).toBe('100') // closed only when it is full
      expect(arc(await at({ soc: 99.4 }))).toBe('95.4')
      expect(await at({ gridHz: 50, acIn: 400, inTotal: 400, minutesToFull: 60 })).toMatch(/data-level="charging"/)
      const low = await at({ soc: 15, minutesLeft: 50 })
      expect(low).toMatch(/data-level="warn"/)
      expect(low).not.toMatch(/bolt/)
      for (const [state, tone] of [['idle', 'idle'], ['reconnecting', 'offline']]) {
        const off = await icon({ state: ref(state), live: ref(false) })
        expect(off).toMatch(new RegExp(`data-level="${tone}".*aria-hidden="true"`, 's'))
        expect(off).not.toMatch(/bolt|aria-label|class="arc"/) // the charge there was is no charge there is
      }
    })
    test('a renamed station still says its model', async () => {
      vi.stubGlobal('localStorage', { getItem: (k: string) => (k === 'smd-station-names' ? JSON.stringify({ names: { 'POWER-0085': 'Кухня' } }) : null), setItem: () => {} })
      expect(text(await page({}, heard({ deviceName: ref('POWER-0085') })))).toMatch(/Кухня Працює від батареї FOSSiBOT F2400 · 2,05 kWh/)
    })
    test('its outages: the one going on marked, the charge and what the battery gave at the right; its readings as tiles', async () => {
      const html = await page({ tab: 'station' })
      expect(text(html)).toMatch(/Останні відключення Уся історія Сьогодні з 13:00 триває 2 год \d+ хв 68 → \d+ % 0,\d+ kWh 0,\d+ приладам, ~0,\d+ — на саму станцію/)
      expect(html).toMatch(/<li[^>]*class="going"/)
      expect(text(html)).toMatch(/Вхід 0 W мережа 0 · сонце 0/)
      expect(text(await page({ tab: 'station' }, heard({ history: ref([]) })))).toMatch(/Відключень за тиждень не було/)
    })
    test('its chart names what is hatched; in Класичний nothing is', async () => {
      const chart = async () => text(await page({ tab: 'station' })).match(/Заряд і потужність.*/)![0]
      expect(await chart()).toMatch(/15 хв 1 год 6 год 24 год 7 днів .*зараз.* заряд, % вихід, W вхід, W без світла немає даних/)
      look.value = CLASSIC
      expect(await chart()).not.toMatch(/немає даних|зараз/)
    })
    test('its events with a dot of their tone; in Класичний the same words without', async () => {
      const card = async () => (await page({ tab: 'station' })).match(/<section[^>]*aria-labelledby="events-h".*?<\/section>/s)![0]
      const dotted = await card()
      expect(text(dotted)).toMatch(/Події \d\d:\d\d Заряд нижче 50 %/)
      expect(dotted.match(/class="dot low"/g)).toHaveLength(1)
      expect(dotted.match(/class="dot /g)).toHaveLength(dotted.match(/<li/g)!.length)
      look.value = CLASSIC
      const plain = await card()
      expect(plain).not.toMatch(/class="dot/)
      expect(text(plain)).toBe(text(dotted))
    })
    test('laid out by default as in the mockup: the flow with the schedule and the outages, then the rest', async () => {
      const order = (t: string, res: RegExp[]) => {
        const at = res.map((re) => t.search(re))
        expect(at.every((i) => i >= 0), String(at)).toBe(true)
        expect(at).toEqual([...at].sort((a, b) => a - b))
      }
      order(text(await page({ mode: 'simple', tab: 'station' })), [/Прилади беруть/, /Світло по годинах/, /Останні відключення/, /Що означають ці слова/])
      order(text(await page({ tab: 'station' })), [/Прилади беруть/, /Світло по годинах/, /Останні відключення/, /Залишок часу/, /Заряд і потужність/, /Події/, /Зв’язок/, /Налаштування станції/])
      const of = (s: 'station' | 'stationDetail') => SKINS.halcyon.defaults[s]?.map((p) => [p.block, p.width])
      expect(of('station')).toEqual([['flow', 8], ['schedule', 4], ['outages', 4], ['glossary', 12]])
      expect(of('stationDetail')).toEqual([
        ['flow', 8], ['schedule', 4], ['outages', 4], ['detailPanel', 12], ['stationChart', 8], ['ports', 4], ['events', 4], ['connection', 4], ['stationSettings', 4],
      ])
    })
  })
})

describe('LookPanel', () => {
  afterEach(() => (look.value = CLASSIC))
  const PALETTES = ['Modern', 'Night', 'Mono', 'Mission', 'Tactile', 'Dot', 'Minimal', 'Condensed', 'Glass', 'Monochrome', 'Porcelain']
  const pressed = (html: string) => [...html.matchAll(/aria-pressed="true"[^>]*>(.*?)<\/button>/gs)].map((m) => text(m[1]).trim())

  test('in Класичний it offers the skins and light or dark, no palettes', async () => {
    const html = await render(LookPanel, {})
    expect(text(html)).toMatch(/Halcyon .*Класичний .*Світла .*Темна .*Як у системі/)
    expect(text(html)).not.toMatch(/Porcelain|Змінити кольори/)
    expect(pressed(html)).toEqual(['Класичний', 'Як у системі'])
  })

  test('in Halcyon it lists the eleven palettes and the five colours, each as it is now', async () => {
    look.value = { ...DEFAULT_LOOK, skin: 'halcyon', palette: 'dot', mode: 'dark', colors: { dot: { warn: '#7b61ff' }, modern: { ok: '#123456' } } }
    const html = await render(LookPanel, {})
    const t = text(html)
    for (const p of PALETTES) expect(t).toContain(` ${p} `)
    expect(t).toMatch(/Night лише темна/)
    expect(pressed(html)).toEqual(['Halcyon', 'Темна', 'Dot'])
    const colors = [...html.matchAll(/<label[^>]*>(.*?)<\/label>/gs)].map((m) => [text(m[1]).trim(), m[1].match(/value="(#\w+)"/)?.[1]])
    // Dot's own accent, green, red and cyan; the user's «Без світла».
    expect(html).toMatch(/<button[^>]*aria-label="Закрити"[^>]*popovertargetaction="hide"/)
    expect(colors).toEqual([['Акцент', '#ff6a50'], ['Світло є', '#5fcf8f'], ['Без світла', '#7b61ff'], ['Тривога', '#ff6b5e'], ['Вхід', '#6fd3ff']])
    expect(t).toMatch(/Повернути кольори теми/)
    look.value = { ...look.value, palette: 'glass' }
    expect(text(await render(LookPanel, {}))).not.toMatch(/Повернути кольори теми/)
  })

  test('Night with «Світла» chosen says why it stays dark', async () => {
    look.value = { ...DEFAULT_LOOK, skin: 'halcyon', palette: 'night', mode: 'light' }
    expect(text(await render(LookPanel, {}))).toMatch(/У Night немає світлих кольорів/)
    // The other palettes are shown as they will be when picked: light. Night itself — dark.
    const swatch = (html: string, title: string) => html.match(new RegExp(`--p-bg:(#\\w+)[^>]*>(?:(?!</button>).)*${title}`, 's'))?.[1]
    const html = await render(LookPanel, {})
    expect([swatch(html, 'Porcelain'), swatch(html, 'Night')]).toEqual(['#ffffff', '#000000'])
    look.value = { ...look.value, mode: 'dark' }
    expect(text(await render(LookPanel, {}))).not.toMatch(/немає світлих кольорів/)
  })
})

describe('settings: the site’s apart from the station’s', () => {
  test('«Налаштування» of the site: the scenarios first, then what is the same for every station', async () => {
    vi.stubGlobal('location', { search: '', hash: '' }) // the station looks for ?demo
    const t = text(await render(SiteSettingsView, { mode: 'simple' }))
    const order = ['Сценарії', 'Черга відключень ДТЕК', 'Мова · Language', 'Схема потоків енергії', 'Настінний екран', 'Перенести на інший пристрій', 'Резервна копія', 'Про застосунок']
    expect(order.map((h) => t.indexOf(h))).toEqual([...order.map((h) => t.indexOf(h))].sort((a, b) => a - b))
    expect(order.every((h) => t.includes(h))).toBe(true)
    expect(t).not.toMatch(/Назва станції|Прибрати станцію/)
  })
  test('moving the settings to another device: from localhost it says the phone cannot open the link', async () => {
    const at = (hostname: string) => ({ search: '', hash: '', hostname, host: `${hostname}:5199`, origin: `http://${hostname}:5199`, pathname: '/SmartHomeDashboard/' })
    vi.stubGlobal('location', at('localhost'))
    expect(text(await render(SiteSettingsView, { mode: 'simple' }))).toMatch(/Сайт відкрито з localhost:5199 — телефон за таким посиланням його не відкриє/)
    vi.stubGlobal('location', at('crosswander.github.io'))
    expect(text(await render(SiteSettingsView, { mode: 'simple' }))).not.toMatch(/телефон за таким посиланням/)
  })
  test('Telegram among the scenarios: the two steps until it is set up, then the chat, a test and a way out', async () => {
    vi.stubGlobal('location', { search: '', hash: '' })
    expect(text(await render(SiteSettingsView, { mode: 'simple' }))).toMatch(/Сценарії.*Telegram.*Черга відключень ДТЕК/)
    expect(text(await render(TelegramCard, {}))).toMatch(/@BotFather, надішліть \/newbot.*Надішліть своєму боту повідомлення \/\d{6} \(у групі — теж\), потім Знайти чат/)
    telegram.value = { token: '123456:AAbb', chat: '42', name: 'Павло' }
    try {
      const t = text(await render(TelegramCard, {}))
      expect(t).toMatch(/Надсилає в чат «Павло».*Надіслати пробне в Telegram.*Вимкнути Telegram/)
      expect(t).not.toMatch(/BotFather|123456:AAbb/) // the token is not shown again
    } finally {
      telegram.value = { token: '', chat: '', name: '' }
    }
  })
  test('the account in the header: none without Firebase keys, «Увійти», the letter with its menu, the error in the menu', async () => {
    vi.stubGlobal('location', { search: '', hash: '' })
    try {
      cloud.state.value = 'off'
      expect(text(await render(AccountButton, {})).trim()).toBe('')
      cloud.state.value = 'out'
      const out = await render(AccountButton, {})
      expect(text(out).trim()).toBe('') // a person icon, in the corner after the clock
      expect(out).toMatch(/aria-label="Увійти"/)
      expect(out).toMatch(/title="Зберігати налаштування й історію в акаунті Google"/)
      expect(await render(HomeBar, { mode: 'simple', page: 'home' })).toMatch(/class="clock".*aria-label="Увійти"/s)
      expect(text(await render(HomeBar, { mode: 'simple', page: 'home' }))).toMatch(/^ ?Розумний дім Огляд/)
      expect(text(await render(SiteSettingsView, { mode: 'simple' }))).not.toMatch(/Хмара|Увійдіть через Google/)
      cloud.error.value = 'Хмара цього сайту — лише для власника.'
      expect(text(await render(AccountButton, {})).trim()).toBe('Хмара цього сайту — лише для власника. Увійти через Google')
      cloud.state.value = 'on'
      cloud.error.value = ''
      cloud.email.value = 'me@example.com'
      cloud.synced.value = new Date(2026, 11, 13, 10, 5).getTime()
      const on = await render(AccountButton, {})
      expect(on).toMatch(/aria-label="Акаунт me@example\.com"/)
      expect(text(on)).toMatch(/M me@example\.com Синхронізовано о 10:05 Вийти Дані на цьому пристрої лишаться\./)
      expect(text(on)).not.toMatch(/Увійти/)
      cloud.state.value = 'syncing'
      expect(text(await render(AccountButton, {}))).toMatch(/me@example\.com Синхронізую… Вийти/)
      cloud.state.value = 'error'
      cloud.error.value = 'Немає інтернету — синхронізую, коли з’явиться.'
      expect(text(await render(AccountButton, {}))).toMatch(/me@example\.com Немає інтернету — синхронізую, коли з’явиться\. Вийти/)
    } finally {
      cloud.state.value = 'off'
      cloud.error.value = ''
      cloud.email.value = ''
      cloud.synced.value = null
    }
  })
  test('a station never connected: its name cannot be typed yet, and it says why (it was lost before)', async () => {
    vi.stubGlobal('location', { search: '', hash: '' })
    const st = useStation()
    const was = st.id.value
    st.id.value = null
    try {
      const html = await render(SettingsView, {})
      expect(html).toMatch(/<input id="station-name"[^>]*disabled/)
      expect(text(html)).toMatch(/Назву можна дати після першого підключення станції/)
    } finally {
      st.id.value = was
    }
  })
  test('a station’s «Налаштування»: only what is its own', async () => {
    vi.stubGlobal('location', { search: '', hash: '' })
    const t = text(await render(SettingsView, {}))
    expect(t).toMatch(/Назва станції.*Підключення.*Налаштування станції · лише перегляд/)
    expect(t).not.toMatch(/Сповіщення|Черга відключень|Схема потоків|Настінний екран|Резервна копія|Про застосунок/)
  })
  test('a station’s «Підключення»: its MAC, and «Відв’язати» to be asked again; the MAC in «Зв’язок» too', async () => {
    vi.stubGlobal('location', { search: '', hash: '' })
    const st = useStation()
    const was = st.id.value
    st.id.value = 'POWER-0084'
    try {
      expect(text(await render(SettingsView, {}))).toMatch(/MAC станції ще не відомий .*однакове ім’я POWER-0084.*Відв’язати/)
      st.mac.value = '08:92:72:3A:22:46'
      expect(text(await render(SettingsView, {}))).toMatch(/Ваша станція: MAC 08:92:72:3A:22:46/)
      expect(text(await render(ConnectionInfo, {}))).toMatch(/MAC 08:92:72:3A:22:46/)
    } finally {
      st.id.value = was
      st.mac.value = null
    }
  })
})

describe('StationSettingsList', () => {
  test('the station’s own timers: what switches off by itself and when, and whether the sockets come on with the light', async () => {
    const t = text(await render(StationSettingsList, { settings: decodeSettings(regsFrom({ 13: 1, 59: 3, 60: 480, 61: 480, 68: 5, 70: 0 })) }))
    expect(t).toMatch(/Вимикаються без навантаження: розетки · 12 V · USB 8 год · 8 год · 3 хв/)
    expect(t).toMatch(/Станція вимикається сама без використання через 5 хв/)
    expect(t).toMatch(/Розетки вмикаються самі, коли є світло ні/)
    const never = text(await render(StationSettingsList, { settings: decodeSettings(regsFrom({ 13: 1, 70: 1 })) }))
    expect(never).toMatch(/розетки · 12 V · USB ніколи · ніколи · ніколи Станція вимикається сама без використання ніколи Розетки вмикаються самі, коли є світло так/)
  })
})

describe('RawRegisters', () => {
  test('every register the site reads is named in the raw table', () => {
    const read = (decode: (r: number[]) => unknown) => {
      const seen = new Set<number>()
      decode(new Proxy(Array<number>(80).fill(0), { get: (t, k) => (typeof k === 'string' && /^[0-9]+$/.test(k) && seen.add(Number(k)), Reflect.get(t, k)) }))
      return [...seen]
    }
    expect(read(decodeStatus).filter((i) => !STATUS_NAMES[i])).toEqual([])
    expect(read(decodeSettings).filter((i) => !SETTINGS_NAMES[i])).toEqual([])
    expect(STATUS_NAMES[20]).toMatch(/розетки/)
  })
})

describe('StationAbout', () => {
  test('the battery and the firmware, as the live F2400 reports them', async () => {
    const t = text(await render(StationAbout, { status: decodeStatus(regsFrom({ 54: 388 })), settings: decodeSettings(regsFrom({ 40: 552, 47: 78, 48: 73, 49: 90, 50: 42 })) }))
    expect(t).toContain('Батарея LiFePO4 · 40 А·год за паспортом')
    expect(t).toContain('Повна ємність, як її рахує станція 38,8 А·год · 97 % паспортної')
    expect(t).toContain('Прошивка: інвертор · BMS · сонячний вхід · панель 78 · 73 · 90 · 42')
  })

  test('a board number when the station gives one; before it is connected, a line instead', async () => {
    const t = text(await render(StationAbout, { status: null, settings: decodeSettings(regsFrom({ 51: 0x0105 })) }))
    expect(t).toContain('Прошивка: зв’язок 5 (плата 1)')
    expect(t).not.toContain('Батарея')
    expect(text(await render(StationAbout, { status: null, settings: null }))).toContain('з’являться після підключення')
  })
})

describe('ConnectionBar', () => {
  test('waiting for the remembered station; how to make the browser remember it', async () => {
    const st = useStation()
    const was = st.state.value
    st.state.value = 'idle'
    st.id.value = 'POWER-0084'
    st.deviceName.value = 'POWER-0084'
    st.waiting.value = true
    const waiting = text(await render(ConnectionBar, {}))
    st.waiting.value = false
    st.remembers.value = false
    const forgets = text(await render(ConnectionBar, {}))
    st.remembers.value = null
    const plain = text(await render(ConnectionBar, {}))
    st.state.value = was
    st.id.value = null
    st.deviceName.value = null
    expect(waiting).toMatch(/Чекаю станцію POWER-0084 Підключусь сама, щойно ви її ввімкнете/)
    expect(waiting).not.toMatch(/Станцію не підключено|chrome:\/\/flags/)
    expect(forgets).toMatch(/Станцію не підключено/)
    expect(forgets).toMatch(/chrome:\/\/flags\/#enable-web-bluetooth-new-permissions-backend/)
    expect(plain).not.toMatch(/chrome:\/\/flags/)
  })
})

describe('EnergyView', () => {
  test('with several stations it names the one whose figures it shows; with one it does not', async () => {
    const { list } = useStations()
    const st = useStation()
    const was = list.value
    st.id.value = 'POWER-0084'
    st.deviceName.value = 'POWER-0084'
    vi.stubGlobal('localStorage', { getItem: (k: string) => (k === 'smd-station-names' ? JSON.stringify({ names: { 'POWER-0084': 'Вітальня' } }) : null), setItem: () => {} })
    try {
      list.value = [st]
      const one = text(await render(EnergyView, {}))
      list.value = [st, { ...st, id: ref('POWER-0099'), deviceName: ref('POWER-0099') }]
      const two = text(await render(EnergyView, {}))
      expect(one).toMatch(/Енергія сьогодні Віддала/)
      expect(two).toMatch(/Енергія сьогодні · Вітальня Віддала/)
    } finally {
      list.value = was
      st.id.value = null
      st.deviceName.value = null
    }
  })
})

describe('HistoryView', () => {
  test('the last day or the whole stored week, with sums and a table to match', async () => {
    const now = new Date(2026, 11, 8, 18, 0).getTime()
    vi.useFakeTimers({ now })
    const st = useStation()
    // Three days of minutes at 60 W out: 1,44 kWh a day.
    st.history.value = Array.from({ length: 3 * 1440 }, (_, i) => ({ t: now - (3 * 1440 - i) * 60_000, soc: 50, inW: 0, outW: 60, grid: true }))
    historyRange.value = 'day'
    const day = text(await render(HistoryView, {}))
    historyRange.value = 'week'
    const week = text(await render(HistoryView, {}))
    st.history.value = []
    historyRange.value = 'day'
    vi.useRealTimers()
    expect(day).toMatch(/Останні 24 години/)
    expect(day).toMatch(/Віддала за добу 1,44 kWh/)
    expect(day).toMatch(/Таблиця по годинах/)
    expect(week).toMatch(/Останні 7 днів/)
    expect(week).toMatch(/Віддала за тиждень 4,32 kWh/)
    expect(week).toMatch(/Таблиця по днях/)
  })
  test('the day table by hour: 24 whole hours, never the same hour twice (yesterday\'s part of it and today\'s)', async () => {
    const now = new Date(2026, 11, 8, 18, 30).getTime()
    vi.useFakeTimers({ now })
    const st = useStation()
    st.history.value = Array.from({ length: 2 * 1440 }, (_, i) => ({ t: now - (2 * 1440 - i) * 60_000, soc: 50, inW: 0, outW: 60, grid: true }))
    historyRange.value = 'day'
    const html = await render(HistoryView, {})
    st.history.value = []
    vi.useRealTimers()
    const hours = [...html.matchAll(/<tr[^>]*><td[^>]*>([^<]*)<\/td>/g)].map((m) => m[1])
    expect(hours).toHaveLength(24)
    expect(new Set(hours).size).toBe(24)
    expect(hours[0]).toBe('19:00')
    expect(hours.at(-1)).toBe('18:00')
  })
})

describe('«Діагностика»: whether the browser keeps the recordings', () => {
  test('kept, may be wiped, or the browser does not say', async () => {
    vi.stubGlobal('location', { search: '', hash: '' })
    try {
      persisted.value = true
      expect(text(await render(DiagnosticsView, {}))).toMatch(/Браузер не зітре ці записи, навіть коли на диску мало місця\./)
      persisted.value = false
      expect(text(await render(DiagnosticsView, {}))).toMatch(/Браузер може стерти записи, коли на диску мало місця, — завантажуйте CSV одразу після цікавого моменту\./)
      persisted.value = null
      expect(text(await render(DiagnosticsView, {}))).not.toMatch(/на диску мало місця/)
    } finally {
      persisted.value = null
    }
  })
})

test('«Зв’язок» with the station not held: read once a minute, not every 3 s', async () => {
  const st = useStation()
  st.share.value = true
  const t = text(await render(ConnectionInfo, {}))
  st.share.value = false
  expect(t).toMatch(/Опитування раз на хвилину, між читаннями станція вільна/)
  expect(t).toMatch(/Читання налаштувань раз на 5 хв/)
})

describe('a station live from the cloud', () => {
  const fed = () => {
    const st = useStation()
    st.lastUpdate.value = null
    st.id.value = 'POWER-0084'
    st.feed({ t: Date.now(), s: regsFrom({ 56: 410, 39: 420 }), c: null, p: { t: Date.now() - 60_000, soc: 41, inW: 0, outW: 420, grid: false } })
    return st
  }
  const reset = (st: Station) => {
    st.id.value = null
    st.source.value = null
    st.status.value = null
    st.lastUpdate.value = null
    st.history.value = []
    st.recent.value = []
  }

  test('«Зв’язок» says the numbers come through the cloud, not «не підключено»', async () => {
    const st = fed()
    try {
      expect(text(await render(ConnectionInfo, {}))).toMatch(/Стан через інший пристрій, із хмари/)
    } finally {
      reset(st)
    }
  })

  test('the device cards count it as current, not as last seen', async () => {
    const st = fed()
    try {
      const t = text(await render(DevicesSection, { mode: 'simple' }))
      expect(t).toMatch(/Працює 41%/)
      expect(t).not.toMatch(/дані щойно|немає зв’язку/)
    } finally {
      reset(st)
    }
  })

  test('the device header says «з хмари · оновлено о HH:MM», not «не підключено»', async () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 13, 14, 7).getTime() })
    const st = fed()
    try {
      const t = text(await render(DeviceHeader, { mode: 'simple' }))
      expect(t).toMatch(/з хмари · оновлено о 14:07/)
      expect(t).not.toMatch(/Не підключено|Немає зв’язку/)
      st.deviceName.value = 'POWER-0084' // «Детальний» names the Bluetooth device instead — but not over «з хмари»
      expect(text(await render(DeviceHeader, { mode: 'detail' }))).toMatch(/з хмари · оновлено о 14:07/)
    } finally {
      st.deviceName.value = null
      reset(st)
      vi.useRealTimers()
    }
  })
})

describe('a new visitor, no station yet', () => {
  test('no FOSSiBOT of their own: «Станцій ще немає», «Пристрої · 0», «Додати станцію»; signed out — sign in to bring theirs', async () => {
    vi.stubGlobal('location', { search: '', hash: '' })
    const st = useStation()
    const was = st.state.value
    st.state.value = 'idle'
    cloud.state.value = 'out'
    try {
      const devices = text(await render(DevicesSection, { mode: 'simple' }))
      expect(devices).toMatch(/Пристрої · 0/)
      expect(devices).toMatch(/Додати станцію Станція поруч — виберіть її у списку Bluetooth\./)
      expect(devices).not.toMatch(/Не підключено|підключіть станцію/)
      expect(text(await render(ConnectionBar, {}))).toMatch(/Станцій ще немає Закрийте застосунок станції — вона тримає лише одне підключення\. Додати станцію/)
      expect(text(await render(HomeView, { mode: 'simple' }))).toMatch(/Станцій ще немає Додайте станцію — .* Уже додавали на іншому пристрої\? Увійдіть \(значок угорі праворуч\) — вона з’явиться тут\./)
      cloud.state.value = 'off'
      expect(text(await render(HomeView, { mode: 'simple' }))).not.toMatch(/Увійдіть/)
    } finally {
      st.state.value = was
      cloud.state.value = 'off'
    }
  })
})

describe('StationScope', () => {
  test('StationScope gives the cards inside it its station, not the current one', async () => {
    const second = { ...useStation(), deviceName: ref<string | null>('POWER-0099') } as Station
    const inside = text(await renderToString(createSSRApp({ render: () => h(StationScope, { station: second }, () => h(DeviceHeader, { mode: 'detail' })) })))
    expect(inside).toContain('bluetooth: POWER-0099')
    expect(text(await render(DeviceHeader, { mode: 'detail' }))).not.toContain('POWER-0099')
  })
})

describe('Огляд from blocks', () => {
  afterEach(() => (layouts.value = { v: 2 }))
  const at = (t: string, re: RegExp) => t.search(re)

  test('Огляд by default shows its cards in today’s order', async () => {
    const t = text(await render(HomeView, { mode: 'simple' }))
    const order = [/Сонце .* Споживання/, /Графік відключень|Світло і заряд по годинах/, /Пристрої · /].map((re) => at(t, re))
    expect(order.every((i) => i >= 0)).toBe(true)
    expect(order).toEqual([...order].sort((a, b) => a - b))
  })

  test('the same block twice renders twice', async () => {
    layouts.value = { v: 2, home: [{ block: 'devices', width: 12 }, { block: 'devices', width: 12 }] }
    expect(text(await render(HomeView, { mode: 'simple' })).match(/Пристрої · /g)).toHaveLength(2)
  })

  test('a card laid out by the window is not offered narrower than it holds', () => {
    // Measured in Chrome at 1070–1920 px: narrower, its numbers overlap or its table runs into the next column.
    const narrowest = (id: string) => Math.min(...BLOCKS[id].widths)
    expect(['now', 'schedule', 'detailPanel', 'metrics', 'energyLosses', 'energyBattery'].map(narrowest)).toEqual([6, 6, 9, 6, 6, 6])
  })

  test('a block this build does not know is left out, the rest drawn', async () => {
    layouts.value = { v: 2, home: [{ block: 'weather', width: 12 }, { block: 'devices', width: 12 }] }
    expect(text(await render(HomeView, { mode: 'simple' }))).toMatch(/Пристрої · /)
  })

  test('a wall block in a grid layout is not drawn', async () => {
    layouts.value = { v: 2, home: [{ block: 'wallClock', width: 12 }, { block: 'devices', width: 12 }] }
    const html = await render(HomeView, { mode: 'simple' })
    expect(html).not.toMatch(/data-block="wallClock"/)
    expect(text(html)).toMatch(/Пристрої · /)
  })

  test('Огляд draws a block through the skin on screen, and a saved layout outlives a change of skin', async () => {
    const was = { ...SKINS.halcyon }
    layouts.value = { v: 2, home: [{ block: 'devices', width: 6 }] }
    SKINS.halcyon.blocks = { devices: { component: { render: () => h('p', 'намальовано скіном') }, widths: [12] } }
    SKINS.halcyon.defaults = { home: [{ block: 'now', width: 12 }] }
    look.value = { ...DEFAULT_LOOK, skin: 'halcyon' }
    try {
      const drawn = text(await render(HomeView, { mode: 'simple' }))
      expect(drawn).toMatch(/намальовано скіном/)
      expect(drawn).not.toMatch(/Пристрої · /)
      // The skin's card holds only the whole row; the width set stays, for the other skin.
      look.value = CLASSIC
      expect(text(await render(HomeView, { mode: 'simple' }))).toMatch(/Пристрої · /)
      expect(layouts.value.home).toEqual([{ block: 'devices', width: 6 }])
      // «Повернути як було» comes back to the skin's own layout.
      look.value = { ...DEFAULT_LOOK, skin: 'halcyon' }
      startEditing('home')
      resetEditing()
      stopEditing(true)
      expect(layouts.value).toEqual({ v: 2 })
      const t = text(await render(HomeView, { mode: 'simple' }))
      expect(t).toMatch(/Сонце/)
      expect(t).not.toMatch(/намальовано скіном/)
    } finally {
      Object.assign(SKINS.halcyon, was)
      look.value = CLASSIC
    }
  })

  test('Halcyon’s new blocks are the site’s own: a layout holding them draws in «Класичний» too', async () => {
    const { current, list, select } = useStations()
    const was = current.value
    list.value = [{ ...useStation(), id: ref('POWER-0084'), status: ref(status({ soc: 41, outTotal: 420, minutesLeft: 146 })), live: ref(true) } as unknown as Station]
    select(list.value[0])
    try {
      layouts.value = { v: 2, home: [{ block: 'scenarios', width: 4 }, { block: 'battery', width: 4 }] }
      expect(look.value.skin).toBe('classic')
      expect(text(await render(HomeView, { mode: 'simple' }))).toMatch(/Сценарії .*Батарея .*41 %/)
      const titles = Object.values(BLOCKS).map((b) => b.title)
      expect(titles.filter((t, i) => titles.indexOf(t) !== i)).toEqual([]) // edit mode tells blocks apart by the title
    } finally {
      list.value = []
      select(was)
    }
  })

  test('a block of a station this device has not got is not drawn', async () => {
    layouts.value = { v: 2, home: [{ block: 'outages', width: 12, station: 'NOPE' }, { block: 'devices', width: 12 }] }
    const t = text(await render(HomeView, { mode: 'simple' }))
    expect(t).not.toMatch(/Останні відключення/)
    expect(t).toMatch(/Пристрої · /)
  })

  test('a layout with places draws every block and says the same', async () => {
    const plain: Placed[] = [{ block: 'now', width: 8 }, { block: 'devices', width: 4 }]
    layouts.value = { v: 2, home: plain }
    const said = text(await render(HomeView, { mode: 'simple' }))
    layouts.value = { v: 2, home: [{ ...plain[0], x: 0, h: 12 }, { ...plain[1], x: 8, top: 3 }] }
    const html = await render(HomeView, { mode: 'simple' })
    expect(text(html)).toBe(said)
    expect(html).toMatch(/class="[^"]*\bfree\b[^"]*blocks"/)
  })

  test('with places, a block of a station this device has not got is not drawn', async () => {
    layouts.value = { v: 2, home: [{ block: 'outages', width: 4, station: 'NOPE', x: 0 }, { block: 'devices', width: 8, x: 4 }] }
    const t = text(await render(HomeView, { mode: 'simple' }))
    expect(t).not.toMatch(/Останні відключення/)
    expect(t).toMatch(/Пристрої · /)
  })

  test('with several stations a station block on Огляд is named', async () => {
    const { list } = useStations()
    const one = (id: string) => ({ ...useStation(), id: ref<string | null>(id), deviceName: ref<string | null>(id) }) as Station
    list.value = [one('POWER-0084'), one('POWER-0099')]
    try {
      layouts.value = { v: 2, home: [{ block: 'outages', width: 12, station: 'POWER-0099' }] }
      expect(text(await render(HomeView, { mode: 'simple' }))).toMatch(/POWER-0099 Останні відключення/)
    } finally {
      list.value = []
    }
  })
})

describe('Станція from blocks', () => {
  afterEach(() => (layouts.value = { v: 2 }))
  const inOrder = (t: string, res: RegExp[]) => {
    const at = res.map((re) => t.search(re))
    expect(at.every((i) => i >= 0)).toBe(true)
    expect(at).toEqual([...at].sort((a, b) => a - b))
  }

  test('Станція simple by default: flows, outages, glossary in order', async () => {
    const st = useStation()
    const was = st.status.value
    st.status.value = status({ soc: 62, outTotal: 50 })
    try {
      inOrder(text(await render(StationView, { mode: 'simple' })), [/Батарея|Прилади беруть/, /Останні відключення/, /Що означають ці слова\?/])
    } finally {
      st.status.value = was
    }
  })

  test('Станція detail by default: panel, chart, metrics, connection, settings, events in order', async () => {
    const st = useStation()
    vi.stubGlobal('window', { setInterval: () => 0 }) // the chart ticks from its setup
    const was = st.status.value
    st.status.value = status({ soc: 62, outTotal: 50 })
    try {
      inOrder(text(await render(StationView, { mode: 'detail' })), [/Заряд 62 %/, /Заряд і потужність/, /Показники · /, /Зв’язок/, /Налаштування станції/, /Події/])
    } finally {
      st.status.value = was
    }
  })
})

describe('Енергія cards as blocks', () => {
  test('each card of Енергія renders as a block on its own', async () => {
    expect(text(await render(EnergyToday, {}))).toMatch(/^ ?Енергія сьогодні Віддала станція/)
    expect(text(await render(EnergyWeek, {}))).toMatch(/^ ?За тиждень День/)
    expect(text(await render(EnergyLosses, {}))).toMatch(/^ ?Втрати за тиждень/)
    expect(text(await render(EnergyCost, {}))).toMatch(/^ ?Вартість зарядки .*Тариф, грн за kWh/)
    expect(text(await render(EnergyMonths, {})).trim()).toBe('') // no months recorded: nothing drawn
    const st = useStation()
    st.wear.value = { since: new Date(2026, 11, 1).getTime(), t: Date.now(), ref: 50, pct: 150 }
    try {
      expect(text(await render(EnergyBattery, {}))).toMatch(/^ ?Батарея .*Повних циклів 1,50/)
    } finally {
      st.wear.value = null
    }
  })
})

describe('editing a layout', () => {
  afterEach(() => {
    stopEditing(false)
    layouts.value = { v: 2 }
  })

  test('the pencil shows only where the layout can be changed', async () => {
    expect(await render(HomeBar, { mode: 'simple', page: 'home', editable: 'home' })).toContain('aria-label="Змінити розкладку"')
    expect(await render(HomeBar, { mode: 'simple', page: 'energy', editable: null })).not.toContain('Змінити розкладку')
  })

  test('in edit mode every block is one thing to press, with a button to take it away', async () => {
    startEditing('home')
    const html = await render(HomeView, { mode: 'simple' })
    for (const t of ['Зараз', 'Потребує уваги', 'Графік відключень', 'Пристрої']) {
      const cell = html.match(new RegExp(`<div[^>]*role="group"[^>]*aria-label="${t}"[^>]*>|<div[^>]*aria-label="${t}"[^>]*role="group"[^>]*>`))
      expect(cell?.[0], t).toContain('tabindex="0"')
      expect(html).toContain(`aria-label="Прибрати «${t}»"`)
    }
    expect(html).not.toContain('Ширина')
    expect(html).not.toContain('Посунути')
    expect(html.match(/ inert/g)).toHaveLength(4) // what is in the blocks is not pressed
    stopEditing(false)
    expect(await render(HomeView, { mode: 'simple' })).not.toMatch(/role="group"[^>]*tabindex|Прибрати «| inert/)
  })

  test('the bar of edit mode stands in place of the page’s own, in both skins', async () => {
    const WORDS = /Додати блок .*Крок назад .*Повернути як було .*Скасувати .*Готово/
    for (const [bar, own] of [[HomeBar, /Енергія/], [HalcyonBar, /Стіна/]] as const) {
      const before = text(await render(bar, { mode: 'simple', page: 'home', editable: 'home' }))
      expect(before).toMatch(own)
      expect(before).not.toMatch(/Готово/)
      startEditing('home')
      const html = await render(bar, { mode: 'simple', page: 'home', editable: 'home' })
      expect(text(html)).toMatch(WORDS)
      expect(html).not.toContain('Змінити розкладку')
      expect(html).not.toContain('aria-label="Деталі"')
      // «Огляд» edited, another page on screen: the page's own bar.
      expect(text(await render(bar, { mode: 'simple', page: 'energy', editable: null }))).not.toMatch(/Готово/)
      stopEditing(false)
    }
    startEditing('home')
    expect(text(await render(HomeBar, { mode: 'simple', page: 'home', editable: 'home' }))).not.toMatch(/Енергія|Деталі/)
    const hal = await render(HalcyonBar, { mode: 'simple', page: 'home', editable: 'home' })
    expect(hal).toContain('class="rail"')
    expect(hal).not.toContain('Швидкий перехід')
  })

  test('nothing to take back, nothing to put back: the buttons say so', async () => {
    const off = async () => [...(await render(HomeBar, { mode: 'simple', page: 'home', editable: 'home' })).matchAll(/<button([^>]*)>/g)].map((m) => / disabled/.test(m[1]))
    startEditing('home')
    expect(await off()).toEqual([false, true, true, false, false])
    change(remove(draft.value, 0))
    expect(await off()).toEqual([false, false, false, false, false])
  })

  test('the menu of a block: sizes, choices with a line on each, its station, its place', async () => {
    const menu = (o: Record<string, unknown> = {}) =>
      render(BlockMenu, {
        title: 'Графік відключень',
        sizes: [{ title: 'Малий', w: 4, h: undefined, on: true }, { title: 'Середній', w: 8, h: 18, on: false }],
        options: BLOCKS.schedule.options!.map((x) => ({ ...x, value: x.key === 'show' ? 'rows' : 'full' })),
        across: true,
        at: { left: 0, top: 0, right: 400, bottom: 300, width: 400, height: 300 },
        ...o,
      })
    const html = await menu()
    const t = text(html)
    expect(t).toMatch(/^ ?Графік відключень Малий Середній Показ .*Вигляд .*Місце .*Прибрати ?$/)
    expect(t).toMatch(/Стовпчики година — стовпчик, висота — заряд .*Як зараз рядки «Світло», «Факт», «Заряд» по годинах/)
    expect(t).toMatch(/Компактно стан, малюнок без підписів, найближча проблема .*Звичайно .*Повністю ще факт за день, легенда, завтра/)
    expect([...html.matchAll(/<button[^>]*aria-pressed="true"[^>]*>(.*?)<\/button>/g)].map((m) => text(m[1]).trim().split(' ')[0])).toEqual(['Малий', 'Як', 'Повністю'])
    for (const a of ['ліворуч', 'вище', 'нижче', 'праворуч']) expect(html).toContain(`aria-label="${a[0].toUpperCase()}${a.slice(1)}"`)
    expect(html).not.toContain('Станція')
    // Fewer columns: only its turn; a phone: no sizes. With stations to pick from — the present one or a named one.
    const phone = await menu({ sizes: [], across: false, stations: [{ id: 'POWER-0084', name: 'Вітальня' }], station: 'POWER-0084' })
    expect(phone).not.toMatch(/Малий|Ліворуч|Праворуч/)
    expect(phone).toContain('aria-label="Вище"')
    expect(text(phone)).toMatch(/Станція Поточна Вітальня/)
  })

  test('the gallery: the blocks the page has not got first, the others marked, none of the wall’s own', async () => {
    const html = await render(Gallery, { screen: 'home', mode: 'simple', on: ['now', 'ports'], wide: () => 300 })
    const names = [...html.matchAll(/aria-label="Додати «([^»]*)»"/g)].map((m) => m[1])
    const grid = Object.values(BLOCKS).filter((b) => !b.screens)
    expect(names).toHaveLength(grid.length)
    expect(names.slice(-2)).toEqual(['Зараз', 'Виходи'])
    expect(names).not.toContain('Годинник')
    expect(text(html).match(/вже є/g)).toHaveLength(2)
    expect(text(html)).toMatch(/Зараз вже є Чи є світло, сонце, споживання й заряд усіх станцій/)
    expect(text(html).match(/зараз порожньо/g)).toHaveLength(grid.length) // seen only where the card is empty (CSS)
    expect(html).toContain('aria-label="Закрити"')
  })

  test('a picked show unfolds the card: folded, it would look the same', () => {
    scheduleFolded.value = true
    BLOCKS.schedule.picked!()
    expect(scheduleFolded.value).toBe(false)
  })

  test('an empty block is a placeholder in edit mode', async () => {
    expect(text(await render(HomeView, { mode: 'simple' }))).not.toMatch(/Потребує уваги/)
    startEditing('home')
    expect(text(await render(HomeView, { mode: 'simple' }))).toMatch(/Потребує уваги — зараз порожньо/)
  })

  test('a block of a removed station is said so in edit mode, and not drawn outside it', async () => {
    layouts.value = { v: 2, home: [{ block: 'outages', width: 12, station: 'NOPE' }] }
    expect(text(await render(HomeView, { mode: 'simple' }))).not.toMatch(/NOPE/)
    startEditing('home')
    expect(text(await render(HomeView, { mode: 'simple' }))).toMatch(/Станцію «NOPE» прибрано/)
  })

  test('Скасувати leaves the saved layout as it was, Готово keeps the draft', () => {
    startEditing('home')
    change(remove(draft.value, 0))
    stopEditing(false)
    expect(layouts.value).toEqual({ v: 2 })
    startEditing('home')
    change(remove(draft.value, 0))
    stopEditing(true)
    expect(layouts.value.home?.map((p) => p.block)).toEqual(['attention', 'schedule', 'devices'])
    expect(editing.value).toBe(null)
  })
})

describe('the wall from blocks', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 15, 15, 19))
    // No full screen in Node; a change of the look is put on <html> once there is a document.
    vi.stubGlobal('document', { documentElement: { dataset: {}, style: Object.assign([], { setProperty: () => {}, removeProperty: () => {} }) } })
    vi.stubGlobal('requestAnimationFrame', () => 0)
  })
  afterEach(() => vi.useRealTimers())

  test('the wall is drawn from its blocks and says the same', async () => {
    const st = useStation()
    const { list } = useStations()
    const [was, wasState] = [st.status.value, st.state.value]
    st.status.value = status({ soc: 62, outTotal: 420, inTotal: 35, minutesLeft: 91 })
    st.state.value = 'connected'
    const one = (id: string) => ({ ...st, id: ref<string | null>(id), deviceName: ref<string | null>(id) }) as Station
    try {
      const html = await render(WallView, {})
      expect(text(html)).toBe(' 15:19 вівторок, 15 грудня Змінити Вийти Світла немає — дім працює від станції Заряд 62 % Заряду вистачить до 16:50 Віддає 420 W · отримує 35 W Торкніться екрана, щоб він не гас. Сценарії працюють, поки сторінка відкрита. ')
      expect(html).toMatch(/data-block="wallCharge"/)
      list.value = [one('POWER-0084'), one('POWER-0099')]
      expect(text(await render(WallView, {}))).toBe(' 15:19 вівторок, 15 грудня Змінити Вийти Світла немає — дім працює від станцій POWER-0084 62 % вистачить до 16:50 POWER-0099 62 % вистачить до 16:50 Віддають 840 W · отримують 70 W Торкніться екрана, щоб він не гас. Сценарії працюють, поки сторінка відкрита. ')
    } finally {
      list.value = []
      st.status.value = was
      st.state.value = wasState
    }
  })

  test('Halcyon’s wall: its parts in their order, the headline in its own words; the skin draws the free one too', async () => {
    look.value = { ...DEFAULT_LOOK, skin: 'halcyon' }
    const st = useStation()
    const [was, wasState] = [st.status.value, st.state.value]
    st.status.value = status({ soc: 62, outTotal: 420, inTotal: 35, minutesLeft: 91 })
    st.state.value = 'connected'
    try {
      const html = await render(WallView, {})
      expect([...html.matchAll(/data-block="(\w+)"/g)].map((m) => m[1])).toEqual(SKINS.halcyon.wall)
      expect(text(html)).toMatch(/^ 15:19 вівторок, 15 грудня Змінити Вийти Від станції Світла немає Коли повернеться — невідомо 62 % FOSSiBOT F2400 вистачить до 16:50 віддає 420 W Станція віддає 420 W · отримує 35 W Світло по годинах Вкажіть свою чергу .* Торкніться/)
      expect(html).toMatch(/class="wall mood-off/)
      wallLayout.value = [{ block: 'wallHeadline', x: 0, y: 0, w: 100, h: 20 }]
      expect(text(await render(WallView, {}))).toMatch(/Від станції Світла немає Коли повернеться — невідомо/)
    } finally {
      wallLayout.value = null
      st.status.value = was
      st.state.value = wasState
    }
  })

  test('Halcyon’s wall: a card with a dial per station; one lost says when its charge is from, one from the cloud is current', async () => {
    look.value = { ...DEFAULT_LOOK, skin: 'halcyon' }
    const { list } = useStations()
    const st = useStation()
    const one = (id: string, more: object = {}) =>
      ({ ...st, id: ref<string | null>(id), deviceName: ref<string | null>(id), status: ref(status({ soc: 62, outTotal: 420, inTotal: 35, minutesLeft: 91 })), live: ref(true), state: ref('connected'), ...more }) as unknown as Station
    const wall = async (...stations: Station[]) => {
      list.value = stations
      return render(WallView, {})
    }
    try {
      const two = await wall(one('POWER-0084'), one('POWER-0099'))
      expect(text(two)).toMatch(/62 % POWER-0084 вистачить до 16:50 віддає 420 W 62 % POWER-0099 вистачить до 16:50 віддає 420 W Станції віддають 840 W · отримують 70 W/)
      expect(two.match(/<line/g)).toHaveLength(2 * 61)

      const gone = await wall(one('POWER-0084', { live: ref(false), state: ref('reconnecting'), lastUpdate: ref(new Date(2026, 11, 15, 15, 7).getTime()) }))
      expect(gone).toMatch(/data-block="wallFlow"/) // its place is kept, for the first «Змінити»
      const lost = text(gone)
      expect(lost).toMatch(/62 % FOSSiBOT F2400 немає зв’язку дані 12 хв тому Світло по годинах/)
      expect(lost).not.toMatch(/вистачить|віддає/)

      expect(text(await wall(one('POWER-0084', { state: ref('idle'), source: ref('cloud') })))).toMatch(/62 % FOSSiBOT F2400 вистачить до 16:50/)
    } finally {
      list.value = []
    }
  })
  test('Halcyon’s wall with no station yet has no card of one', async () => {
    look.value = { ...DEFAULT_LOOK, skin: 'halcyon' }
    const { state } = useStation()
    const was = state.value
    state.value = 'idle'
    try {
      const html = await render(WallView, {})
      expect(text(html)).toMatch(/Станцій ще немає/)
      expect(html).not.toMatch(/data-block="wall(Charge|Flow)"/)
    } finally {
      state.value = was
    }
  })

  test('a wall laid out freely draws its boxes, and only the blocks it knows', async () => {
    wallLayout.value = [
      { block: 'wallHeadline', x: 0, y: 0, w: 100, h: 20 },
      { block: 'gone', x: 0, y: 20, w: 50, h: 50 },
      { block: 'glossary', x: 50, y: 20, w: 50, h: 80 },
    ]
    try {
      const html = await render(WallView, {})
      expect(html).toMatch(/data-block="wallHeadline"/)
      expect(html).not.toMatch(/data-block="wallClock"/) // today's parts are not drawn
      expect(html).toMatch(/left:50%;top:20%;width:50%;height:80%;/)
      expect(text(html)).toMatch(/Що означають ці слова\?/)
      expect(text(html)).toMatch(/Змінити .*Вийти/)
    } finally {
      wallLayout.value = null
    }
  })
})
