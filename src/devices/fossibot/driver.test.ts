import { expect, test } from 'vitest'
import { fossibotF2400 } from './driver'
import { frame, regsFrom } from './fixtures'

test('the parser turns status and settings frames into readings', () => {
  const p = fossibotF2400.parser()
  const out = p.push(frame(0x04, regsFrom({ 56: 412, 39: 420 })))
  expect(out).toHaveLength(1)
  expect('status' in out[0] && out[0].status.soc).toBe(41.2)
  const set = p.push(frame(0x03, regsFrom({ 13: 5, 67: 1000 })))
  expect('settings' in set[0] && set[0].settings.chargeLimit).toBe(100)
})

test('the parser counts frames it threw away', () => {
  const p = fossibotF2400.parser()
  const bad = frame(0x04, regsFrom({}))
  bad[100] ^= 0xff
  p.push(bad)
  expect(p.rejected).toBe(1)
  expect(p.crcIgnored).toBe(false)
})

test('F2400: 2048 Wh, named by its model until the user names it', () => {
  expect(fossibotF2400.capacityWh).toBe(2048)
  expect(fossibotF2400.model).toBe('FOSSiBOT F2400')
  expect(fossibotF2400.id).toBe('fossibot-f2400')
})

test('decode gives what the parser gives for the same registers', () => {
  const s = regsFrom({ 56: 410, 59: 170 })
  const c = regsFrom({ 66: 100, 67: 1000 })
  const p = fossibotF2400.parser()
  const [st] = p.push(frame(0x04, s))
  const [set] = p.push(frame(0x03, c))
  expect(fossibotF2400.decode!(s, c)).toEqual({ status: 'status' in st && st.status, settings: 'settings' in set && set.settings })
  expect(fossibotF2400.decode!(s, null).settings).toBeNull()
})
