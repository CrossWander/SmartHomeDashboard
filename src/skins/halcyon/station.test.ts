import { expect, test } from 'vitest'
import css from './station.css?raw'

test("each rule names a card of the station's: a bare class can be another card's (.flows is in «Пристрої» too)", () => {
  const rules = [...css.matchAll(/^\s*(?:@container[^{]*\{ )?:root\[data-skin='halcyon'\] (?:body )?([^{]+)\{/gm)].map((m) => m[1].trim())
  expect(rules.length).toBeGreaterThan(40)
  expect(rules.filter((r) => !/^(\.on-device |\.card[.:]|:is\(\.card\.)/.test(r))).toEqual([])
})
