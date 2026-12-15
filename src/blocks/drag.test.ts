import { describe, expect, it } from 'vitest'
import { dropIndex } from './drag'

describe('dropIndex', () => {
  it('in a row: before or after the nearest block by its half, counted without the dragged one', () => {
    const row = [0, 100, 200].map((left) => ({ left, top: 0, width: 90, height: 50 }))
    expect(dropIndex(row, 140, 10, 0)).toBe(0) // left of the second's centre: stays before it
    expect(dropIndex(row, 160, 10, 0)).toBe(1)
    expect(dropIndex(row, 290, 10, 0)).toBe(2)
    expect(dropIndex(row, 900, 10, 0)).toBe(2)
  })

  it('in a column: the same by height', () => {
    const col = [0, 100, 200].map((top) => ({ left: 0, top, width: 90, height: 50 }))
    expect(dropIndex(col, 10, 110, 0)).toBe(0)
    expect(dropIndex(col, 10, 135, 0)).toBe(1)
    expect(dropIndex(col, 10, 240, 0)).toBe(2)
    expect(dropIndex(col, 10, 900, 0)).toBe(2)
  })

  it('dragging the last one up the column', () => {
    const col = [0, 100, 200].map((top) => ({ left: 0, top, width: 90, height: 50 }))
    expect(dropIndex(col, 10, 10, 2)).toBe(0)
    expect(dropIndex(col, 10, 140, 2)).toBe(2)
  })
})
