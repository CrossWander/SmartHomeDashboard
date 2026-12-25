import { describe, expect, test } from 'vitest'
import { clampBox, moveBox, readWall, seedWall } from './wall'

describe('the free wall', () => {
  test('seedWall turns what is on screen into percent', () => {
    expect(seedWall([{ block: 'wallClock', left: 40, top: 30, width: 400, height: 80 }], { w: 800, h: 600 })).toEqual([{ block: 'wallClock', x: 5, y: 5, w: 50, h: 13.5 }])
  })

  test('seedWall puts a wall block that draws nothing now in the middle, to be placed', () => {
    const parts = [{ block: 'wallClock', left: 40, top: 30, width: 400, height: 80 }]
    expect(seedWall(parts, { w: 800, h: 600 }, ['wallClock', 'wallCharge'])).toEqual([
      { block: 'wallClock', x: 5, y: 5, w: 50, h: 13.5 },
      { block: 'wallCharge', x: 30, y: 35, w: 40, h: 30 },
    ])
  })

  test('seedWall squeezes a wall taller than the screen into it: no part goes over another', () => {
    const parts = [
      { block: 'wallCharge', left: 0, top: 100, width: 800, height: 500 },
      { block: 'wallSchedule', left: 0, top: 600, width: 800, height: 200 },
    ]
    expect(seedWall(parts, { w: 800, h: 600 })).toEqual([
      { block: 'wallCharge', x: 0, y: 12.5, w: 100, h: 62.5 },
      { block: 'wallSchedule', x: 0, y: 75, w: 100, h: 25 },
    ])
  })

  test('clampBox keeps a box on the screen', () => {
    expect(clampBox({ block: 'b', x: 90, y: -3, w: 30, h: 2 })).toEqual({ block: 'b', x: 70, y: 0, w: 30, h: 5 })
    expect(clampBox({ block: 'b', x: 10.3, y: 20.8, w: 140, h: 33.33 })).toEqual({ block: 'b', x: 0, y: 21, w: 100, h: 33.5 })
  })

  test('moveBox: a box moves or grows by its corner, never off the screen', () => {
    const b = { block: 'b', x: 60, y: 10, w: 30, h: 20 }
    expect(moveBox(b, 5.2, -20, 'move')).toEqual({ block: 'b', x: 65, y: 0, w: 30, h: 20 })
    expect(moveBox(b, 25, 10, 'size')).toEqual({ block: 'b', x: 60, y: 10, w: 40, h: 30 })
    expect(moveBox(b, -40, -30, 'size')).toEqual({ block: 'b', x: 60, y: 10, w: 5, h: 5 })
  })

  test('readWall: no key or broken JSON is today’s wall', () => {
    const known = (id: string) => id !== 'gone'
    expect(readWall(null, known)).toBe(null)
    expect(readWall('[', known)).toBe(null)
    expect(readWall('{"v":1}', known)).toBe(null)
    expect(readWall('[{"block":"gone","x":0,"y":0,"w":10,"h":10},{"block":"wallClock","x":95,"y":0,"w":10,"h":10,"station":"POWER-1"},{"block":"wallFlow","x":"a"}]', known)).toEqual([
      { block: 'wallClock', x: 90, y: 0, w: 10, h: 10, station: 'POWER-1' },
    ])
  })
})
