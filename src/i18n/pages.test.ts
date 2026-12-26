// Whole pages in each language, as a visitor gets them: two stations of the demo, the schedule loaded, an outage going on.
import { afterEach, describe, expect, test, vi } from 'vitest'
import { createSSRApp, nextTick } from 'vue'
import { renderToString } from 'vue/server-renderer'

afterEach(() => {
  vi.useRealTimers()
  vi.doUnmock('../devices/core/tabTitle')
  vi.unstubAllGlobals()
  vi.resetModules()
})

const HASHES = ['', '#energy', '#devices', '#rooms', '#site', '#station', '#control', '#settings', '#history', '#all', '#diag', '#wall']
const NOW = new Date(2026, 11, 24, 15, 19).getTime()

/** The modules anew in this language, with what the site keeps on a device. */
async function site(lang: string, kept: Record<string, string> = {}) {
  vi.resetModules()
  vi.useFakeTimers({ now: NOW })
  const mem = new Map(Object.entries({ 'smd-lang': lang, 'smd-queue': '14.1', 'smd-tariff': '4,32', 'smd-tariff-zones': '[{"from":23,"to":7,"uah":"2,16"}]', ...kept }))
  vi.stubGlobal('localStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) })
  vi.stubGlobal('location', { hash: '', pathname: '/', search: '?demo=2', host: 'localhost', href: 'http://localhost/' })
  vi.stubGlobal('history', { replaceState: () => {} })
  vi.stubGlobal('window', { addEventListener: () => {}, setInterval: () => 0 })
  vi.stubGlobal('fetch', async () => new Response('', { status: 500 }))
  vi.doMock('../devices/core/tabTitle', () => ({ watchTitle: () => {} })) // it needs a document
  const { useStations } = await import('../devices/core/stations')
  const { useSchedule } = await import('../devices/core/schedule')
  useStations()
  await vi.advanceTimersByTimeAsync(5000) // the demo connects and is read
  const sch = useSchedule()
  const off = (a: number, b: number) => Array.from({ length: 48 }, (_, i) => !(i / 2 >= a && i / 2 < b))
  await nextTick()
  sch.days.value = { '2026-12-24': off(13, 17), '2026-12-25': off(0, 2) }
  sch.state.value = 'ok'
  return useStations().list.value
}
/** What is said and what is not in the language, with the words around. */
const strange = (html: string, foreign: RegExp) => [...html.replace(/<!--.*?-->/gs, '').matchAll(new RegExp(`[^<>"]*${foreign.source}[^<>"]*`, 'g'))].map((m) => m[0].trim())
const OWN = ['Language · Мова', 'Українська', 'Русский'] // on the card of the languages, each in its own
const FOREIGN = { en: /[\u0400-\u04ff«»№]/, ru: /[іїєґІЇЄҐ]/ }

describe.each(['en', 'ru'] as const)('in %s', (lang) => {
  test('every page of both skins, simple and detailed, says nothing in Ukrainian', { timeout: 60_000 }, async () => {
    const found = new Set<string>()
    let drawn = 0
    for (const mode of ['simple', 'detail']) {
      const list = await site(lang, { 'smd-mode': mode })
      expect(list.map((s) => s.status.value?.soc)).toEqual([41, 78])
      const { default: App } = await import('../App.vue')
      const { look, DEFAULT_LOOK } = await import('../skins/look')
      for (const skin of ['classic', 'halcyon'] as const) {
        look.value = { ...DEFAULT_LOOK, skin }
        for (const hash of HASHES) {
          location.hash = hash
          // The wall asks it for the full screen; to the rest none is a sign that they are in a test.
          if (hash === '#wall') vi.stubGlobal('document', { documentElement: {} })
          const html = await renderToString(createSSRApp(App))
          Reflect.deleteProperty(globalThis, 'document')
          drawn += html.length
          if (hash === '#site') {
            expect(html).toContain(lang === 'en' ? 'Language · Мова' : 'Язык · Language')
            expect([...html.matchAll(/<button[^>]* lang="(\w+)"[^>]*aria-pressed="(\w+)"[^>]*>([^<]+)</g)].map((m) => m.slice(1))).toEqual([['uk', 'false', 'Українська'], ['en', `${lang === 'en'}`, 'English'], ['ru', `${lang === 'ru'}`, 'Русский']])
          }
          for (const s of strange(html, FOREIGN[lang]).filter((x) => !OWN.includes(x))) found.add(`${skin} ${mode} ${hash} ${s}`)
        }
      }
    }
    expect([...found]).toEqual([])
    expect(drawn).toBeGreaterThan(1_000_000) // the pages are there, not their empty states
  })

  test('the notifications, for the system and for Telegram, and why a station did not connect', async () => {
    const list = await site(lang)
    const s = await import('../devices/core/scenarios')
    const { explainConnectError } = await import('../devices/core/station')
    const kinds = [
      { kind: 'socBelow', pct: 20 }, { kind: 'socAbove', pct: 90 }, { kind: 'gridOff', min: 0 }, { kind: 'gridOn', min: 2 }, { kind: 'shortOfReturn' }, { kind: 'charged' },
      { kind: 'linkLost', min: 5 }, { kind: 'outageSoon', min: 30 }, { kind: 'socketsIdle', min: 30 }, { kind: 'fault' },
    ] as Parameters<typeof s.messageOf>[0][]
    const said = [
      ...kinds.map((c) => s.messageOf(c, list[0].status.value)),
      s.messageOf(kinds[3], null, { start: NOW, end: NOW + 3_600_000, minutes: 60, usedKWh: 0.5, socFrom: 80, socTo: 60 } as never),
      explainConnectError(new Error('GATT Server is disconnected')), explainConnectError(Object.assign(new Error('x'), { name: 'TimeoutError' })), explainConnectError(Object.assign(new Error('x'), { name: 'SecurityError' })),
    ]
    expect(said.filter((x) => !x)).toEqual([])
    expect(said.filter((x) => FOREIGN[lang].test(x!))).toEqual([])
  })
})

// «Power on» with «off» under it says that the grid is gone, not that its message is switched off.
test.each([['en', 'Power is back', 'Power on'], ['ru', 'Свет вернулся', 'Свет есть']])('in %s the notification that the power came back is not named as the state', async (lang, name, state) => {
  await site(lang)
  const html = await renderToString(createSSRApp((await import('../components/ScenarioTiles.vue')).default))
  expect(html).toContain(name)
  expect(html).not.toContain(state)
})
