import { describe, expect, test } from 'vitest'
import { fnv, keyClass, planPull, planPush } from './sync'

describe('keyClass', () => {
  test('classes by the spec; anything else stays on the device', () => {
    expect(['smd-queue', 'smd-stations', 'smd-return'].map(keyClass)).toEqual(['house', 'house', 'house'])
    expect(['smd-days:POWER-0084', 'smd-battery-wear:POWER-0084', 'smd-own-no-sockets-fossibot', 'smd-fact-days'].map(keyClass)).toEqual(['record', 'record', 'record', 'record'])
    expect(keyClass('smd-station-macs')).toBe('house') // which station is the user's, the same on every device
    expect(keyClass('smd-layout')).toBe('house') // the blocks of the screens; the wall's stays on its device
    expect(['smd-wall-layout', 'smd-lang'].map(keyClass)).toEqual([null, null])
    expect(['smd-telegram', 'smd-cloud-sent', 'smd-share-link:POWER-0084', 'smd-battery-wear', 'smd-schedule', 'other'].map(keyClass)).toEqual([null, null, null, null, null, null])
  })
})

describe('fnv', () => {
  test('eight hex digits, the same for the same text, different for a different one', () => {
    expect(fnv('1.2')).toMatch(/^[0-9a-f]{8}$/)
    expect(fnv('1.2')).toBe(fnv('1.2'))
    expect(fnv('1.2')).not.toBe(fnv('1.3'))
  })
})

describe('planPull', () => {
  test('a key document of another shape (a console edit, a later format) is passed over, not taken or thrown on', () => {
    const cloud = { 'smd-queue': { at: 5 }, 'smd-tariff': { v: { x: 1 }, at: 5 }, 'smd-mode': { v: 'detail', at: 5 } } as never
    expect(planPull({}, {}, cloud).apply).toEqual({ 'smd-mode': 'detail' })
  })

  test('first contact: the cloud wins, so a fresh device does not overwrite it', () => {
    const r = planPull({ 'smd-queue': '3.1' }, {}, { 'smd-queue': { v: '1.2', at: 5 } })
    expect(r.apply).toEqual({ 'smd-queue': '1.2' })
    expect(r.sent['smd-queue']).toEqual({ h: fnv('1.2'), at: 5 })
  })

  test('a house key edited here and not sent yet beats a newer cloud one; untouched here, the newer cloud one comes in', () => {
    const sent = { 'smd-queue': { h: fnv('1.2'), at: 5 } }
    expect(planPull({ 'smd-queue': '3.1' }, sent, { 'smd-queue': { v: '2.2', at: 9 } }).apply).toEqual({})
    expect(planPull({ 'smd-queue': '1.2' }, sent, { 'smd-queue': { v: '2.2', at: 9 } }).apply).toEqual({ 'smd-queue': '2.2' })
  })

  test('accumulated keys: a newer cloud version wins even over a local change; an older one changes nothing', () => {
    const sent = { 'smd-days:A': { h: fnv('x'), at: 5 } }
    expect(planPull({ 'smd-days:A': 'y' }, sent, { 'smd-days:A': { v: 'z', at: 9 } }).apply).toEqual({ 'smd-days:A': 'z' })
    expect(planPull({ 'smd-days:A': 'y' }, sent, { 'smd-days:A': { v: 'z', at: 5 } }).apply).toEqual({})
  })

  test('cloud keys of no class are never taken', () => {
    expect(planPull({}, {}, { 'smd-telegram': { v: 't', at: 9 } }).apply).toEqual({})
  })

  test('the same value here and there: nothing to apply, but it counts as synced', () => {
    const r = planPull({ 'smd-queue': '1.2' }, {}, { 'smd-queue': { v: '1.2', at: 5 } })
    expect(r.apply).toEqual({})
    expect(r.sent['smd-queue']).toEqual({ h: fnv('1.2'), at: 5 })
  })
})

describe('planPush', () => {
  test('what changed here since it was sent; accumulated only while a station is connected', () => {
    const sent = { 'smd-queue': { h: fnv('1.2'), at: 5 }, 'smd-days:A': { h: fnv('x'), at: 5 } }
    const local = { 'smd-queue': '3.1', 'smd-days:A': 'y', 'smd-tariff': '4,32', 'smd-telegram': 't' }
    expect(planPush(local, sent, false, 100).write.map((w) => w.key)).toEqual(['smd-queue', 'smd-tariff'])
    const r = planPush(local, sent, true, 100)
    expect(r.write).toContainEqual({ key: 'smd-days:A', v: 'y', at: 100 })
    expect(r.sent['smd-queue']).toEqual({ h: fnv('3.1'), at: 100 })
    expect(planPush({ 'smd-queue': '1.2' }, sent, true, 100).write).toEqual([])
  })
})
