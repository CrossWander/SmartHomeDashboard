// A browser told to keep nothing for sites throws at the very word `localStorage`, and the page stayed white. Such a page
// gets a storage of its own, for as long as it is open. Imported by i18n/lang.ts, so it is here before all that reads one.
export let closed = false

function forThisPage(): Storage {
  const m = new Map<string, string>()
  return {
    get length() { return m.size },
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, String(v)),
    removeItem: (k) => void m.delete(k),
    clear: () => m.clear(),
  }
}
for (const name of ['localStorage', 'sessionStorage'] as const) {
  try {
    void globalThis[name]
  } catch {
    closed = true
    Object.defineProperty(globalThis, name, { value: forThisPage(), configurable: true })
  }
}
