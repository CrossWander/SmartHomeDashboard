import { describe, expect, test } from 'vitest'
import { decodeSettings, type Status } from '../fossibot/protocol'
import { regsFrom, status } from '../fossibot/fixtures'
import { attentionList, homeBanner, homeOverview, stationCard, stationLabels, type Input } from './overview'

const MIN = 60_000
const now = new Date(2026, 10, 30, 12, 30).getTime()
const settings = decodeSettings(regsFrom({ 66: 100, 67: 1000 })) // limits 10 % and 100 %
const onBattery = (f: Partial<Status> = {}) => status({ soc: 41, outTotal: 420, minutesLeft: 91, gridHz: 0, ...f })
const input = (over: Partial<Input> = {}): Input => ({
  status: onBattery(), settings, state: 'connected', now, lastUpdate: now, offSince: now - 134 * MIN, returnAt: null, name: 'FOSSiBOT F2400', capacityWh: 2048, ...over,
})

describe('what the pages take apart', () => {
  test('the banner in two halves: the headline and what goes on with it', () => {
    expect(homeBanner(input())).toMatchObject({ title: 'Світла немає 2 год 14 хв — дім працює від станції', head: 'Світла немає 2 год 14 хв', rest: 'дім працює від станції' })
    expect(homeBanner(input({ status: null, state: 'idle' }))).toMatchObject({ head: 'Станцію не підключено', rest: null })
    const two = homeOverview([input({ name: 'Вітальня' }), input({ name: 'Кухня' })]).banner
    expect(two).toMatchObject({ head: 'Світла немає 2 год 14 хв', rest: 'дім працює від станцій' })
  })
  test('a card’s note without the power it charges with; the rows that say the flow', () => {
    const evening = new Date(2026, 10, 30, 22, 0).getTime()
    const card = stationCard(input({ now: evening, lastUpdate: evening, offSince: null, status: status({ soc: 30, gridHz: 50, inTotal: 850, outTotal: 30, minutesToFull: 700 }) }))
    expect([card.note, card.rest]).toEqual(['+850 W, повна завтра о 09:40', 'повна завтра о 09:40'])
    expect(card.details.map((d) => !!d.flow)).toEqual([true, true, false])
    const drains = stationCard(input())
    expect(drains.rest).toBe(drains.note)
  })
})

describe('edge states', () => {
  test('charging slower than two days says "понад 2 доби", not a bare time of another day', () => {
    const slow = status({ soc: 30, gridHz: 50, inTotal: 60, outTotal: 30, minutesToFull: 4 * 1440 + 90 })
    expect(homeBanner(input({ status: slow, offSince: null })).text).toBe('Буде повною за понад 2 доби.')
    expect(stationCard(input({ status: slow, offSince: null })).note).toBe('+60 W, повна за понад 2 доби')
  })

  test('disconnected on purpose, connecting without data, no Bluetooth: the banner says which', () => {
    expect(homeBanner(input({ state: 'idle' })).title).toBe('Станцію не підключено')
    expect(homeBanner(input({ state: 'reconnecting', status: null })).title).toBe('Підключення до станції…')
    expect(homeBanner(input({ state: 'unsupported', status: null })).title).toBe('Цей браузер не підтримує Bluetooth')
    expect(stationCard(input({ state: 'reconnecting', status: null })).word).toBe('Підключення…')
  })

  test('at 100 % still taking power, the BMS evening out the cells: the card says so, not «Заряджається»', () => {
    const s = status({ soc: 100, gridHz: 50, acIn: 112, inTotal: 112, minutesToFull: 1, balancing: true })
    expect(stationCard(input({ status: s, offSince: null })).word).toBe('Вирівнює комірки')
  })

  test('the card carries the name the user gave the station, the model until then', () => {
    expect(stationCard(input()).name).toBe('FOSSiBOT F2400')
    expect(stationCard(input({ name: 'Вітальня' })).name).toBe('Вітальня')
  })

  test('the card names the station’s Bluetooth name, so two unnamed stations differ', () => {
    expect(stationCard(input({ deviceName: 'POWER-0084' })).sub).toBe('Портативна станція · POWER-0084')
    expect(stationCard(input({ deviceName: null })).sub).toBe('Портативна станція · Bluetooth') // a new station, not yet connected
  })

  test('grid on: the card does not say "раніше за світло"', () => {
    const s = onBattery({ gridHz: 50, acIn: 100, inTotal: 100, minutesLeft: 170 })
    expect(stationCard(input({ status: s, returnAt: new Date(now + 210 * MIN) })).note).not.toMatch(/раніше за світло/)
  })
})

describe('homeBanner', () => {
  test('no power: for how long, how long the charge lasts, when the power is due', () => {
    expect(homeBanner(input({ returnAt: new Date(now + 98 * MIN) }))).toMatchObject({
      tone: 'off',
      title: 'Світла немає 2 год 14 хв — дім працює від станції',
      text: 'Заряду вистачить приблизно на 1 год 31 хв — до 14:01. За графіком світло повернеться ~14:08.',
    })
    expect(homeBanner(input({ offSince: null })).title).toBe('Світла немає — дім працює від станції')
  })

  test('power on: charging or charged', () => {
    const charging = status({ soc: 41, gridHz: 50, inTotal: 1100, outTotal: 150, minutesToFull: 70 })
    expect(homeBanner(input({ status: charging, offSince: null }))).toMatchObject({ tone: 'on', title: 'Світло є — станція заряджається', text: 'Буде повною о 13:40.' })
    const full = status({ soc: 100, gridHz: 50, inTotal: 150, outTotal: 150 })
    expect(homeBanner(input({ status: full, offSince: null }))).toMatchObject({ tone: 'on', title: 'Світло є — станція заряджена', text: 'Прилади живляться від мережі.' })
  })

  test('no data, or the link is down: says so instead of old numbers as if current', () => {
    expect(homeBanner(input({ status: null, state: 'idle' })).title).toBe('Станцію не підключено')
    expect(homeBanner(input({ status: null, state: 'idle', blank: true }))).toMatchObject({
      tone: 'none', title: 'Станцій ще немає', text: 'Додайте станцію — тут буде видно, чи є світло і на скільки вистачить заряду.',
    })
    expect(homeBanner(input({ state: 'reconnecting', lastUpdate: now - 5 * MIN }))).toMatchObject({
      tone: 'none', title: 'Немає зв’язку зі станцією', text: 'Останні дані о 12:25: заряд 41 %.',
    })
    // A document from the cloud can be days old: the day is said, not just the time.
    expect(homeBanner(input({ state: 'idle', lastUpdate: now - 24 * 60 * MIN })).text).toBe('Останні дані вчора о 12:30: заряд 41 %.')
    expect(homeBanner(input({ state: 'idle', lastUpdate: now - 3 * 24 * 60 * MIN })).text).toBe('Останні дані 27 листопада о 12:30: заряд 41 %.')
  })
})

describe('attentionList', () => {
  test('short of the scheduled power return: by how much and what load would make it, past what the station spends itself', () => {
    // 64 % of 2048 Wh for 200 min is ~393 W from the battery: 300 W to the appliances, ~93 W the station's own.
    const s = onBattery({ outTotal: 300, minutesLeft: 200, soc: 64 })
    expect(attentionList(input({ status: s, returnAt: new Date(now + 250 * MIN) }))).toEqual([
      {
        tone: 'warn',
        title: 'Станція сяде раніше, ніж дадуть світло',
        text: 'Вистачить до 15:50, світло ~16:40. Щоб дотягнути, навантаження має бути до 220 W (зараз 300 W).',
      },
    ])
  })

  test('the load that would make it stays while the load jumps: it is counted over the minutes of the time left', () => {
    const s = onBattery({ outTotal: 280, outSmoothed: 300, minutesLeft: 200, soc: 64 })
    expect(attentionList(input({ status: s, returnAt: new Date(now + 250 * MIN) }))[0].text).toMatch(/до 220 W \(зараз 280 W\)/)
  })

  test('the station’s faults, each on its own, before the charge', () => {
    expect(attentionList(input({ status: onBattery({ soc: 15, minutesLeft: 100, faults: ['Перша', 'Друга'] }) }))).toEqual([
      { tone: 'err', title: 'Станція повідомляє про помилку', text: 'Перша' },
      { tone: 'err', title: 'Станція повідомляє про помилку', text: 'Друга' },
      { tone: 'warn', title: 'Станція потребує уваги', text: 'Заряд 15 % — близько до порогу розряду 10 %' },
    ])
    expect(attentionList(input({ status: onBattery({ soc: 64, minutesLeft: 300, faults: ['Перша'] }) }), 'Вітальня')).toEqual([
      { tone: 'err', title: 'Вітальня повідомляє про помилку', text: 'Перша' },
    ])
  })

  test('low charge with the grid back and charging is not a worry: no attention', () => {
    expect(attentionList(input({ status: status({ soc: 15, gridHz: 50, acIn: 500, inTotal: 500, minutesToFull: 90 }) }))).toEqual([])
    expect(attentionList(input({ status: status({ soc: 8, gridHz: 50, acIn: 500, inTotal: 500, minutesToFull: 90 }) }))).toEqual([])
  })

  test('low charge, a lost link, and nothing when all is well', () => {
    expect(attentionList(input({ status: onBattery({ soc: 15, minutesLeft: 100 }) }))).toEqual([
      { tone: 'warn', title: 'Станція потребує уваги', text: 'Заряд 15 % — близько до порогу розряду 10 %' },
    ])
    expect(attentionList(input({ state: 'reconnecting', lastUpdate: now - 5 * MIN }))).toEqual([
      { tone: 'err', title: 'Станція не на зв’язку', text: 'Дані 5 хв тому. Сайт перепідключається сам.' },
    ])
    expect(attentionList(input({ status: onBattery({ soc: 64, minutesLeft: 300 }) }))).toEqual([])
  })
})

describe('homeOverview', () => {
  const lounge = (over: Partial<Input> = {}) => input({ name: 'Вітальня', ...over })
  const kitchen = (over: Partial<Input> = {}) => input({ name: 'Кухня', status: onBattery({ soc: 78, outTotal: 150, minutesLeft: 300 }), offSince: now - 20 * MIN, ...over })

  test('one station: the banner, the numbers and «Потребує уваги» as before', () => {
    const one = lounge({ state: 'reconnecting', lastUpdate: now - 5 * MIN })
    const h = homeOverview([one])
    expect(h.banner).toEqual(homeBanner(one))
    expect(h.attention).toEqual([{ ...attentionList(one)[0], at: 0 }])
    expect(h.stats).toMatchObject({ many: false, sunW: 0, useW: 420, soc: 41, kwh: 0.84, capKwh: 2.05 }) // old numbers shown, as before
  })

  test('several stations, none on line: the banner is about all of them, not the first one', () => {
    const h = homeOverview([lounge({ state: 'idle', lastUpdate: now - 50 * MIN }), kitchen({ state: 'reconnecting', lastUpdate: now - 5 * MIN })])
    expect(h.banner).toMatchObject({ tone: 'none', title: 'Жодна станція не на зв’язку', text: 'Останні дані: Вітальня — о 11:40, 41 % · Кухня — о 12:25, 78 %.' })
  })

  test('no power at any station: the outage from the station that saw it first, each station’s own runway', () => {
    const h = homeOverview([lounge(), kitchen()])
    expect(h.banner).toMatchObject({ tone: 'off', title: 'Світла немає 2 год 14 хв — дім працює від станцій', text: 'Заряду вистачить: Вітальня — до 14:01 · Кухня — до 17:30.' })
    const due = homeOverview([lounge({ returnAt: new Date(now + 98 * MIN) }), kitchen({ returnAt: new Date(now + 98 * MIN) })])
    expect(due.banner.text).toBe('Заряду вистачить: Вітальня — до 14:01 · Кухня — до 17:30. За графіком світло повернеться ~14:08.')
  })

  test('since when it is as it is: the outage from the first to see it, the light from the first station in the socket', () => {
    expect(homeOverview([lounge(), kitchen()]).since).toBe(now - 134 * MIN)
    const lit = (onSince: number | null) => ({ status: status({ soc: 41, gridHz: 50 }), offSince: null, onSince })
    expect(homeOverview([lounge(lit(now - 30 * MIN)), kitchen(lit(now - 40 * MIN))]).since).toBe(now - 40 * MIN)
    expect(homeOverview([lounge(lit(now - 30 * MIN)), kitchen()]).since).toBe(now - 30 * MIN) // the kitchen's is out of the socket: no outage
    expect(homeOverview([lounge(lit(null))]).since).toBe(null)
    expect(homeOverview([lounge({ state: 'reconnecting' })]).since).toBe(null)
  })

  test('the numbers add up over the stations: sun, use, and one charge for all the batteries', () => {
    expect(homeOverview([lounge(), kitchen()]).stats).toEqual({ many: true, sunW: 0, inW: 0, useW: 570, soc: 59.5, kwh: 2.44, capKwh: 4.1 })
  })

  test('power at one station is power in the house; the other says it runs from its battery', () => {
    const charging = status({ soc: 41, gridHz: 50, inTotal: 1100, outTotal: 150, minutesToFull: 70 })
    expect(homeOverview([lounge({ status: charging, offSince: null }), kitchen()]).banner).toMatchObject({
      tone: 'on', title: 'Світло є', text: 'Вітальня — повна о 13:40 · Кухня — від батареї, до 17:30.',
    })
  })

  test('two stations with the same name (neither named yet) are told apart by their Bluetooth names', () => {
    const h = homeOverview([input({ deviceName: 'POWER-0084' }), kitchen({ name: 'FOSSiBOT F2400', deviceName: 'POWER-0085' })])
    expect(h.banner.text).toBe('Заряду вистачить: POWER-0084 — до 14:01 · POWER-0085 — до 17:30.')
  })
  test('the names the pages show: the given name, the Bluetooth name where two are the same', () => {
    expect(stationLabels([input({ deviceName: 'POWER-0084' }), input({ deviceName: 'POWER-0085' }), input({ name: 'Кухня' })])).toEqual(['POWER-0084', 'POWER-0085', 'Кухня'])
  })

  test('a station without a link is left out of the sums and named in «Потребує уваги»', () => {
    const h = homeOverview([lounge(), kitchen({ state: 'reconnecting', lastUpdate: now - 5 * MIN })])
    expect(h.banner.text).toBe('Заряду вистачить: Вітальня — до 14:01. 1 станція не на зв’язку.')
    expect(h.stats).toMatchObject({ useW: 420, soc: 41 })
    expect(h.attention).toEqual([{ tone: 'err', title: 'Кухня не на зв’язку', text: 'Дані 5 хв тому. Сайт перепідключається сам.', at: 1 }])
  })

  test('the stations without a link counted in Ukrainian: 2 станції, 5 станцій, 11 станцій, 21 станція', () => {
    const away = (n: number) => Array.from({ length: n }, () => kitchen({ state: 'reconnecting', lastUpdate: now - 5 * MIN }))
    const tail = (n: number) => homeOverview([lounge(), ...away(n)]).banner.text.replace(/^.*\. /, '')
    expect([2, 5, 11, 21].map(tail)).toEqual([
      '2 станції не на зв’язку.',
      '5 станцій не на зв’язку.',
      '11 станцій не на зв’язку.',
      '21 станція не на зв’язку.',
    ])
  })
})

describe('stationCard', () => {
  test('on battery: "Працює", the charge, until when it lasts; read-only, link to the station', () => {
    expect(stationCard(input({ status: onBattery({ soc: 64, minutesLeft: 300 }) }))).toMatchObject({
      tone: 'ok', word: 'Працює', value: '64 %', note: 'вистачить до 17:30', lock: true, href: '#station',
    })
  })

  test('short of the power return, charging, not connected, link lost', () => {
    const short = stationCard(input({ status: onBattery({ outTotal: 300, minutesLeft: 200, soc: 64 }), returnAt: new Date(now + 250 * MIN) }))
    expect(short).toMatchObject({ tone: 'warn', word: 'Потребує уваги', note: 'вистачить до 15:50 — раніше за світло' })
    const charging = status({ soc: 41, gridHz: 50, inTotal: 1100, outTotal: 150, minutesToFull: 70 })
    expect(stationCard(input({ status: charging }))).toMatchObject({ tone: 'info', word: 'Заряджається', note: '+1100 W, повна о 13:40' })
    expect(stationCard(input({ status: null, state: 'idle' }))).toMatchObject({ tone: 'idle', word: 'Не підключено', value: '—', note: 'підключіть станцію' })
    expect(stationCard(input({ state: 'reconnecting', lastUpdate: now - 5 * MIN }))).toMatchObject({ tone: 'err', word: 'Немає зв’язку', note: 'дані 5 хв тому' })
  })
})
