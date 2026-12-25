// A block or its corner carried by the pointer: a mouse at once, a finger once it has been held still, or else it scrolls
// the page. Escape, a second finger or a lost pointer: nothing is done.
/** move: px from where it began, the page scrolled meanwhile counted. end: done — let go, not broken off. */
export type Moves = { start(): void; move(dx: number, dy: number): void; end(done: boolean): void; tap?(): void }

const SLIP = 4 // px: less is a press, not a move
const WAIT = 8 // px a finger may shift while it is held
const EDGE = 48 // px from the top or bottom of the window where the page starts to scroll

const PRESSED = 'a, button, input, select, textarea, summary, label, [data-touch]' // [data-touch]: a chart that shows its values

/** A finger held still on el for ms, unless on something that takes a press itself. Returns what takes this off. */
export function longPress(el: HTMLElement, ms: number, onPress: () => void): () => void {
  const off = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  let [x, y] = [0, 0]
  let ours = false // the press is a long one or may become it: the browser's own menu stays away
  const stop = () => {
    if (timer === undefined) return
    clearTimeout(timer)
    timer = undefined
    ours = false
  }
  const listen = (type: string, f: (e: PointerEvent) => void) => el.addEventListener(type, f as EventListener, { signal: off.signal })
  listen('pointerdown', (e) => {
    const second = timer !== undefined
    stop()
    ours = !second && e.pointerType === 'touch' && !(e.target as Element).closest(PRESSED)
    if (!ours) return
    ;[x, y] = [e.clientX, e.clientY]
    timer = setTimeout(() => {
      timer = undefined
      onPress()
    }, ms)
  })
  listen('pointermove', (e) => Math.hypot(e.clientX - x, e.clientY - y) >= WAIT && stop())
  listen('pointerup', stop)
  listen('pointercancel', stop)
  listen('contextmenu', (e) => ours && e.preventDefault())
  return () => {
    stop()
    off.abort()
  }
}

/** Follows the pointer that has just come down on el; hold: ms it is to be held first. Returns what breaks it off. */
export function follow(e: PointerEvent, el: HTMLElement, m: Moves, { hold = 0 }: { hold?: number } = {}): () => void {
  const from = { x: e.clientX, y: e.clientY + window.scrollY }
  let [x, y] = [e.clientX, e.clientY]
  let [on, moved] = [false, false]
  let frame = 0
  const off = new AbortController()
  const listen = <E extends Event>(to: EventTarget, type: string, f: (ev: E) => void) =>
    to.addEventListener(type, f as unknown as EventListener, { signal: off.signal, capture: to === window })
  const timer = hold ? setTimeout(start, hold) : undefined

  function start() {
    on = true
    m.start()
    tick()
  }
  // px past the edge's band, at the top less than 0. Begun inside the band, it counts from there: a corner taken at the
  // window's very bottom does not run away by itself.
  const past = () => {
    const [top, bottom] = [Math.min(EDGE, e.clientY), Math.max(window.innerHeight - EDGE, e.clientY)]
    return Math.max(-EDGE, Math.min(EDGE, y < top ? y - top : y > bottom ? y - bottom : 0))
  }
  const move = () => m.move(x - from.x, y + window.scrollY - from.y)
  function tick() {
    if (moved && past()) window.scrollBy(0, Math.round(past() / 5))
    move()
    frame = requestAnimationFrame(tick)
  }
  function stop(done = false) {
    if (off.signal.aborted) return
    off.abort()
    clearTimeout(timer)
    cancelAnimationFrame(frame)
    if (on) m.end(done)
  }

  listen<PointerEvent>(el, 'pointermove', (ev) => {
    if (ev.pointerId !== e.pointerId) return
    ;[x, y] = [ev.clientX, ev.clientY]
    const far = Math.hypot(x - from.x, y + window.scrollY - from.y)
    if (!on && hold && far > WAIT) return stop()
    moved ||= far > SLIP && (on || !hold)
    if (!on && moved) start()
  })
  listen<PointerEvent>(el, 'pointerup', (ev) => {
    if (ev.pointerId !== e.pointerId) return
    ;[x, y] = [ev.clientX, ev.clientY]
    if (moved) move()
    stop(moved)
    if (!moved) m.tap?.()
  })
  listen(el, 'pointercancel', () => stop())
  listen(el, 'lostpointercapture', () => stop())
  listen<PointerEvent>(window, 'pointerdown', (ev) => ev.pointerId !== e.pointerId && stop())
  listen<KeyboardEvent>(window, 'keydown', (ev) => {
    if (ev.key !== 'Escape' || !on) return
    ev.preventDefault()
    ev.stopPropagation()
    stop()
  })
  // A finger held long brings the browser's own menu.
  listen(window, 'contextmenu', (ev) => on && ev.preventDefault())
  el.setPointerCapture(e.pointerId)
  return () => stop()
}
