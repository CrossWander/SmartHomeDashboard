import { expect, test } from 'vitest'

// The site must only ever send the two read commands from protocol.ts.
// This test fails if anything that could write to the station appears in src/.
const sources = import.meta.glob<string>(['/src/**/*.{ts,vue}', '!/src/**/*.test.ts'], {
  query: '?raw',
  import: 'default',
  eager: true,
})

test('scans the real sources', () => {
  expect(Object.keys(sources)).toContain('/src/devices/fossibot/protocol.ts')
})

test('no Modbus write (0x06) or Wi-Fi config (0x07) function codes', () => {
  for (const [file, code] of Object.entries(sources)) {
    expect(code, file).not.toMatch(/\b0x0*[67]\b/i)
  }
})

test('no write-without-response path', () => {
  for (const [file, code] of Object.entries(sources)) {
    expect(code, file).not.toContain('writeValueWithoutResponse')
  }
})

test('writeValue lives only in ble.ts and only sends the read commands', () => {
  for (const [file, code] of Object.entries(sources)) {
    if (!code.includes('writeValue')) continue
    expect(file).toBe('/src/devices/fossibot/ble.ts')
    for (const [, arg] of code.matchAll(/\.writeValue\w*\(([^)]*)\)/g)) {
      const idents = arg.replace(/'[^']*'/g, '').match(/[A-Za-z_]\w*/g) ?? []
      for (const id of idents) expect(['readCommand', 'kind'], `${file}: ${arg}`).toContain(id)
    }
  }
})
