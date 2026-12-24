import { expect, test } from 'vitest'
import { contrast, inkOn, mix, over, textShade } from './contrast'

test('black on white is 21, a colour on itself is 1, either way round', () => {
  expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 1)
  expect(contrast('#ffffff', '#000000')).toBeCloseTo(21, 1)
  expect(contrast('#8e9dff', '#8e9dff')).toBeCloseTo(1, 5)
  expect(contrast('#767676', '#ffffff')).toBeCloseTo(4.54, 2) // the known lightest grey for text on white
})
test('a translucent colour over a solid one; a solid one covers it', () => {
  expect(over('rgba(255, 255, 255, 0.5)', '#000000')).toBe('#808080')
  expect(over('rgba(200, 0, 0, 0.25)', '#ffffff')).toBe('#f1bfbf')
  expect(over('#151922', '#ffffff')).toBe('#151922')
})
test('a mix in per cent', () => {
  expect(mix('#ffffff', '#000000', 20)).toBe('#333333')
  expect(mix('#ff0000', '#0000ff', 0)).toBe('#0000ff')
})
test('a shade too light for text on white is darkened just enough, and stays the same hue', () => {
  const t = textShade('#ffb36b', ['#ffffff'])
  expect(contrast(t, '#ffffff')).toBeGreaterThanOrEqual(4.5)
  expect(contrast(t, '#ffffff')).toBeLessThan(4.8)
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(t.slice(i, i + 2), 16))
  expect(r).toBeGreaterThan(g)
  expect(g).toBeGreaterThan(b)
})
test('a colour that already reads is kept as it is', () => expect(textShade('#eef1f7', ['#151922', '#242933'])).toBe('#eef1f7'))
test('it reads on every ground, not only on the first', () => {
  const grounds = ['#000000', '#3a3f4a']
  const t = textShade('#6a7587', grounds)
  for (const g of grounds) expect(contrast(t, g)).toBeGreaterThanOrEqual(4.5)
})
test('ink on a fill: black or white, whichever reads better, never under 4.5:1', () => {
  expect(inkOn('#cdf25e')).toBe('#000000')
  expect(inkOn('#5563e0')).toBe('#ffffff')
  for (let v = 0; v < 256; v++) {
    const grey = `#${v.toString(16).padStart(2, '0').repeat(3)}`
    expect(contrast(inkOn(grey), grey)).toBeGreaterThanOrEqual(4.5)
  }
})
