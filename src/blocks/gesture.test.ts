import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { follow } from './gesture'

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

describe('follow', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    seen.length = 0
    el = Object.assign(new EventTarget(), { setPointerCapture: () => {} }) as unknown as HTMLElement
    win = Object.assign(new EventTarget(), { scrollY: 0, innerHeight: 800, scrollBy: (_: number, y: number) => void (win.scrollY += y) })
    vi.stubGlobal('window', win)
    vi.stubGlobal('requestAnimationFrame', (f: () => void) => setTimeout(f, 16))
    vi.stubGlobal('cancelAnimationFrame', (t: number) => clearTimeout(t))
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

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
