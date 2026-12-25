import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { follow, longPress } from './gesture'

type At = { x?: number; y?: number; id?: number }
const event = (type: string, { x = 100, y = 100, id = 1 }: At = {}) => Object.assign(new Event(type, { cancelable: true }), { pointerId: id, clientX: x, clientY: y }) as unknown as PointerEvent
const key = (k: string) => Object.assign(new Event('keydown', { cancelable: true }), { key: k })

let el: HTMLElement & EventTarget
let win: EventTarget & { scrollY: number; innerHeight: number; scrollBy: (x: number, y: number) => void }
const seen: string[] = []
const moves = {
  start: () => void seen.push('start'),
  move: (dx: number, dy: number) => void seen.push(`move ${dx} ${dy}`),
  end: (done: boolean) => void seen.push(`end ${done}`),
  tap: () => void seen.push('tap'),
}
const go = (hold = 0) => follow(event('pointerdown'), el, moves, { hold })
const send = (type: string, at?: At) => el.dispatchEvent(event(type, at))

/** What the press began on: «card», or one of what is pressed by itself. */
let on = 'card'
beforeEach(() => {
  vi.useFakeTimers()
  seen.length = 0
  on = 'card'
  el = Object.assign(new EventTarget(), { setPointerCapture: () => {}, closest: (of: string) => (of.split(', ').includes(on) ? el : null) }) as unknown as HTMLElement
  win = Object.assign(new EventTarget(), { scrollY: 0, innerHeight: 800, scrollBy: (_: number, y: number) => void (win.scrollY += y) })
  vi.stubGlobal('window', win)
  vi.stubGlobal('requestAnimationFrame', (f: () => void) => setTimeout(f, 16))
  vi.stubGlobal('cancelAnimationFrame', (t: number) => clearTimeout(t))
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('longPress', () => {
  const down = (o: At & { type?: string } = {}) => el.dispatchEvent(Object.assign(event('pointerdown', o), { pointerType: o.type ?? 'touch' }))
  const press = vi.fn()
  let off: () => void
  beforeEach(() => {
    press.mockClear()
    off = longPress(el, 500, press)
  })

  test('a finger held 500 ms: once', () => {
    down()
    send('pointermove', { x: 103 })
    vi.advanceTimersByTime(499)
    expect(press).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(press).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(2000)
    send('pointerup')
    expect(press).toHaveBeenCalledTimes(1)
  })
  test.each([
    ['moved 8 px', () => send('pointermove', { y: 108 })],
    ['let go', () => send('pointerup')],
    ['taken by the page’s scrolling', () => send('pointercancel')],
    ['joined by a second finger', () => down({ id: 2 })],
    ['listened to no more', () => off()],
  ])('%s — nothing', (_, what) => {
    down()
    vi.advanceTimersByTime(200)
    what()
    vi.advanceTimersByTime(2000)
    expect(press).not.toHaveBeenCalled()
  })
  test('a mouse selects text', () => {
    down({ type: 'mouse' })
    vi.advanceTimersByTime(2000)
    expect(press).not.toHaveBeenCalled()
  })
  test.each(['a', 'button', 'input', 'select', 'textarea', 'summary', 'label', '[data-touch]'])('begun on %s — its own press', (what) => {
    on = what
    down()
    vi.advanceTimersByTime(2000)
    expect(press).not.toHaveBeenCalled()
  })
  test('the browser’s own menu does not come over it', () => {
    const menu = () => event('contextmenu')
    const alone = menu()
    el.dispatchEvent(alone)
    expect(alone.defaultPrevented).toBe(false)
    down()
    vi.advanceTimersByTime(450) // Android brings it a little earlier
    const early = menu()
    el.dispatchEvent(early)
    expect(early.defaultPrevented).toBe(true)
    vi.advanceTimersByTime(50)
    expect(press).toHaveBeenCalledTimes(1)
    const late = menu()
    el.dispatchEvent(late)
    expect(late.defaultPrevented).toBe(true)
  })
})

describe('follow', () => {
  test('a mouse starts after 4 px, less is a tap', () => {
    go()
    send('pointermove', { x: 103 })
    send('pointerup', { x: 103 })
    expect(seen).toEqual(['tap'])
    seen.length = 0
    go()
    send('pointermove', { x: 105 })
    expect(seen[0]).toBe('start')
    send('pointermove', { x: 130, y: 90 })
    send('pointerup', { x: 131, y: 90 })
    expect(seen.slice(-2)).toEqual(['move 31 -10', 'end true'])
    expect(seen).not.toContain('tap')
  })

  test('a finger that moves 10 px in the first 200 ms starts nothing: the page scrolls', () => {
    go(200)
    vi.advanceTimersByTime(120)
    send('pointermove', { y: 110 })
    vi.advanceTimersByTime(500)
    send('pointermove', { y: 160 })
    send('pointerup', { y: 160 })
    expect(seen).toEqual([])
  })

  test('a finger held 200 ms carries', () => {
    go(200)
    send('pointermove', { y: 103 }) // a finger is never quite still
    vi.advanceTimersByTime(199)
    expect(seen).toEqual([])
    vi.advanceTimersByTime(1)
    expect(seen[0]).toBe('start')
    send('pointermove', { x: 140, y: 150 })
    vi.advanceTimersByTime(16)
    expect(seen.at(-1)).toBe('move 40 50')
    send('pointerup', { x: 140, y: 150 })
    expect(seen.at(-1)).toBe('end true')
  })

  test('a finger’s tap, a slow one too', () => {
    go(200)
    vi.advanceTimersByTime(80)
    send('pointerup')
    expect(seen).toEqual(['tap'])
    seen.length = 0
    go(200)
    vi.advanceTimersByTime(300)
    send('pointerup', { x: 102 })
    expect(seen[0]).toBe('start')
    expect(seen.slice(-2)).toEqual(['end false', 'tap'])
  })

  test.each([
    ['a second finger', () => win.dispatchEvent(event('pointerdown', { id: 2 }))],
    ['a lost pointer', () => send('pointercancel')],
    ['Escape', () => win.dispatchEvent(key('Escape'))],
  ])('%s ends it with nothing done', (_, stop) => {
    go()
    send('pointermove', { x: 150 })
    stop()
    expect(seen.at(-1)).toBe('end false')
    const n = seen.length
    send('pointermove', { x: 190 })
    send('pointerup', { x: 190 })
    vi.advanceTimersByTime(100)
    expect(seen).toHaveLength(n)
  })

  test('a second finger before it began: nothing at all', () => {
    go(200)
    win.dispatchEvent(event('pointerdown', { id: 2 }))
    vi.advanceTimersByTime(500)
    send('pointerup')
    expect(seen).toEqual([])
  })

  test('another pointer’s moves are not its own', () => {
    go()
    send('pointermove', { x: 150 })
    vi.advanceTimersByTime(16)
    send('pointermove', { x: 400, id: 2 })
    vi.advanceTimersByTime(16)
    expect(seen.at(-1)).toBe('move 50 0')
  })

  test('what it returns stops it', () => {
    const stop = go()
    send('pointermove', { x: 150 })
    stop()
    expect(seen.at(-1)).toBe('end false')
    stop()
    expect(seen.filter((s) => s.startsWith('end'))).toHaveLength(1)
  })

  test('begun at the very edge, the page scrolls only once the pointer goes further to it, and never in leaps', () => {
    follow(event('pointerdown', { y: 780 }), el, moves)
    send('pointermove', { x: 160, y: 779 })
    vi.advanceTimersByTime(16 * 20)
    expect(win.scrollY).toBe(0)
    send('pointermove', { x: 160, y: 789 })
    vi.advanceTimersByTime(16 * 10)
    expect(win.scrollY).toBeGreaterThan(10)
    expect(win.scrollY).toBeLessThan(30)
    const was = win.scrollY
    send('pointermove', { x: 160, y: 3000 })
    vi.advanceTimersByTime(16)
    expect(win.scrollY - was).toBeLessThanOrEqual(20)
    send('pointercancel')
  })

  test('near the edge of the window the page scrolls, and the scrolled counts as moved', () => {
    go()
    send('pointermove', { y: 790 })
    vi.advanceTimersByTime(16 * 10)
    expect(win.scrollY).toBeGreaterThan(50)
    expect(seen.at(-1)).toBe(`move 0 ${690 + win.scrollY}`)
    const was = win.scrollY
    send('pointermove', { y: 400 })
    vi.advanceTimersByTime(16 * 10)
    expect(win.scrollY - was).toBeLessThan(20)
    send('pointercancel')
  })
})
