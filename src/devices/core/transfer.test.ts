import { beforeEach, expect, test, vi } from 'vitest'
import { layoutOf, readLayouts, type Placed } from '../../blocks/layout'
import { applySettings, readSettingsLink, settingsLink, settingsQuestion } from './transfer'

let saved: Record<string, string>
beforeEach(() => {
  saved = {}
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => saved[k] ?? null,
    setItem: (k: string, v: string) => (saved[k] = v),
    removeItem: (k: string) => delete saved[k],
  })
})

const hashOf = (link: string) => new URL(link).hash

test('a settings link carries the settings and nothing else, and reads back the same', async () => {
  saved = {
    'smd-scenarios': JSON.stringify({ rules: [{ id: 'low', on: true, when: [{ pct: 20 }] }], everyMin: 30 }),
    'smd-queue': '17.1',
    'smd-tariff': '4.32',
    'smd-tariff-zones': '[{"from":23,"to":7,"uah":"2.16"}]',
    'smd-station-names': JSON.stringify({ 'POWER-0084': 'Кухня' }),
    'smd-days:POWER-0084': '{}',
    'smd-own-draw:POWER-0084': '{}',
    'smd-stations': '[]',
  }
  const link = await settingsLink('https://x.github.io/SmartHomeDashboard/')
  expect(link).toMatch(/^https:\/\/x\.github\.io\/SmartHomeDashboard\/#settings=[\w-]+$/)
  expect(await readSettingsLink(hashOf(link))).toEqual({
    'smd-scenarios': saved['smd-scenarios'],
    'smd-queue': '17.1',
    'smd-tariff': '4.32',
    'smd-tariff-zones': '[{"from":23,"to":7,"uah":"2.16"}]',
    'smd-station-names': saved['smd-station-names'],
  })
})

test('the names go without the station this device connected last: the other device would start with it in its list', async () => {
  saved = { 'smd-station-names': JSON.stringify({ last: 'POWER-0084', names: { 'POWER-0084': 'Кухня' } }) }
  const s = await readSettingsLink(hashOf(await settingsLink('https://x.github.io/SmartHomeDashboard/')))
  expect(JSON.parse(s!['smd-station-names'])).toEqual({ names: { 'POWER-0084': 'Кухня' } })
})

test('applying puts in the other device’s settings: one it has not set is unset here too, history stays', () => {
  saved = { 'smd-tariff': '4.32', 'smd-queue': '3.2', 'smd-days:POWER-0084': '{}' }
  applySettings({ 'smd-queue': '17.1' })
  expect(saved).toEqual({ 'smd-queue': '17.1', 'smd-days:POWER-0084': '{}' })
})

test('the question says what the link replaces here, and what it unsets because the other device never set it', () => {
  const here: Record<string, string> = { 'smd-scenarios': '{"rules":[]}', 'smd-queue': '3.2', 'smd-tariff': '4.32', 'smd-mode': 'detail', 'smd-days:POWER-0084': '{}' }
  const get = (k: string) => here[k] ?? null
  expect(settingsQuestion({ 'smd-queue': '17.1', 'smd-tariff-zones': '[]', 'smd-mode': 'detail' }, get)).toBe(
    'Застосувати налаштування з іншого пристрою?\n' +
      'Замінить: чергу, зони тарифу.\n' +
      'Скине до початкових, як на тому пристрої: сценарії, тариф.\n' +
      'Історія лишиться.',
  )
  expect(settingsQuestion({ 'smd-scenarios': '{"rules":[]}', 'smd-queue': '3.2', 'smd-tariff': '4.32', 'smd-mode': 'detail' }, get)).toBe(
    'Застосувати налаштування з іншого пристрою?\nТут уже такі самі — нічого не зміниться.\nІсторія лишиться.',
  )
})

test('station names that differ only by the old «last» field kept here are not «замінить»: the link never carries it', () => {
  const names = { names: { 'POWER-0084': 'Вітальня' } }
  const get = (k: string) => (k === 'smd-station-names' ? JSON.stringify({ ...names, last: 'POWER-0084' }) : null)
  expect(settingsQuestion({ 'smd-station-names': JSON.stringify(names) }, get)).toBe(
    'Застосувати налаштування з іншого пристрою?\nТут уже такі самі — нічого не зміниться.\nІсторія лишиться.',
  )
})

test('the link carries the layout of the screens, not the wall’s: that one is for its screen', async () => {
  saved = { 'smd-layout': '{"v":1}', 'smd-wall-layout': '[]' }
  const s = await readSettingsLink(hashOf(await settingsLink('https://x.github.io/SmartHomeDashboard/')))
  expect(s).toEqual({ 'smd-layout': '{"v":1}' })
  expect(settingsQuestion(s!, () => null)).toContain('розкладку')
})

test('the link carries places and heights of blocks', async () => {
  const home: Placed[] = [{ block: 'now', width: 8, x: 0, h: 12 }, { block: 'battery', width: 4, x: 8, top: 3, size: 'full' }]
  saved = { 'smd-layout': JSON.stringify({ v: 2, home }) }
  const s = await readSettingsLink(hashOf(await settingsLink('https://x.github.io/SmartHomeDashboard/')))
  expect(layoutOf(readLayouts(s!['smd-layout']), 'home', () => true)).toEqual(home)
})

test('a broken link, or one with anything but the settings, is refused', async () => {
  expect(await readSettingsLink('#settings=not-a-link')).toBeNull()
  saved = { 'smd-queue': '17.1' }
  const good = hashOf(await settingsLink('https://x/'))
  expect(await readSettingsLink(good.slice(0, -6))).toBeNull()
  // A link made by hand to write history or another key.
  const bytes = await new Response(new Response(JSON.stringify({ 'smd-days:POWER-0084': '{}' })).body!.pipeThrough(new CompressionStream('deflate'))).arrayBuffer()
  const foreign = btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  expect(await readSettingsLink(`#settings=${foreign}`)).toBeNull()
})

test('a link that unpacks into far more than settings ever are is refused (a zip bomb would hang the tab)', async () => {
  const huge = JSON.stringify({ 'smd-queue': 'x'.repeat(10_000_000) })
  const bytes = await new Response(new Response(huge).body!.pipeThrough(new CompressionStream('deflate'))).arrayBuffer()
  expect(bytes.byteLength).toBeLessThan(20_000) // fits in a link
  const bomb = btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  expect(await readSettingsLink(`#settings=${bomb}`)).toBeNull()
})
