import { expect, test } from 'vitest'
import css from './station.css?raw'
import wall from './wall.css?raw'

const rulesOf = (css: string) => [...css.matchAll(/^\s*(?:@container[^{]*\{ )?:root\[data-skin='halcyon'\] (?:body )?([^{]+)\{/gm)].map((m) => m[1].trim())

test("each rule names a card of the station's: a bare class can be another card's (.flows is in «Пристрої» too)", () => {
  const rules = rulesOf(css)
  expect(rules.length).toBeGreaterThan(40)
  expect(rules.filter((r) => !/^(\.on-device |\.card[.:]|:is\(\.card\.)/.test(r))).toEqual([])
})
test('each rule of the wall names the wall, for the same reason', () => {
  const rules = rulesOf(wall)
  expect(rules.length).toBeGreaterThan(10)
  expect(rules.filter((r) => !r.startsWith('.wall'))).toEqual([])
})
