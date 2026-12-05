import { expect, test } from 'vitest'
import { status } from '../fossibot/fixtures'
import { badgeOf, titleOf } from './tabTitle'

test('connected: the charge and what the battery gains or loses, then the app', () => {
  expect(titleOf(status({ soc: 91.4, inTotal: 0, outTotal: 393 }), 'connected')).toBe('91 % · −393 W · Дім')
  expect(titleOf(status({ soc: 60, inTotal: 700, outTotal: 100 }), 'connected')).toBe('60 % · +600 W · Дім')
})

test('a battery that neither gains nor loses shows only the charge', () => {
  expect(titleOf(status({ soc: 100, inTotal: 150, outTotal: 148 }), 'connected')).toBe('100 % · Дім')
})

test('not connected, or the numbers are old: just the app', () => {
  expect(titleOf(null, 'idle')).toBe('Дім')
  expect(titleOf(status({ soc: 91, outTotal: 393 }), 'reconnecting')).toBe('Дім')
})

test('the app badge is the charge while connected, nothing otherwise', () => {
  expect(badgeOf(status({ soc: 91.6 }), 'connected')).toBe(92)
  expect(badgeOf(status({ soc: 91.6 }), 'reconnecting')).toBeNull()
  expect(badgeOf(null, 'idle')).toBeNull()
})
