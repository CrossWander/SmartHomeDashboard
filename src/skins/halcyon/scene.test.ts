import { expect, test } from 'vitest'
import { dayPart } from './scene'

test('the part of the day goes by the sun of that day', () => {
  const at = (month: number, h: number, m = 0) => dayPart(new Date(2026, month, 21, h, m).getTime())
  expect([at(11, 6), at(11, 8), at(11, 12), at(11, 15, 30), at(11, 18)]).toEqual(['night', 'morning', 'day', 'evening', 'night'])
  expect([at(5, 5), at(5, 12), at(5, 18), at(5, 20, 30), at(5, 23)]).toEqual(['morning', 'day', 'day', 'evening', 'night'])
})
