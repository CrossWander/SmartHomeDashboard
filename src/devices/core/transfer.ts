// The settings, not the history, from one device to another as a link (or its QR code): the same scenarios, queue,
// tariff, station names, flow view and mode on the phone as on the computer. The data rides after «#», so it never
// reaches the server.
import { tr } from '../../i18n/tr'
export const LINK = '#settings='
// Each setting with what the question before applying calls it.
const WHAT: Record<string, string> = {
  'smd-scenarios': tr`сценарії`,
  'smd-queue': tr`чергу`,
  'smd-tariff': tr`тариф`,
  'smd-tariff-zones': tr`зони тарифу`,
  'smd-station-names': tr`назви станцій`,
  'smd-flow-view': tr`вигляд схеми`,
  'smd-mode': tr`режим`,
  'smd-layout': tr`розкладку`,
}
const SETTINGS = Object.keys(WHAT)
export type Settings = Record<string, string>

const toB64url = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const fromB64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))

// The names, not the station this device connected last: a device with no list yet would start with it in its own.
// So the link never carries «last»; what is kept here is compared without it too.
function withoutLast(names: string | null): string | null {
  try {
    const n = JSON.parse(names ?? 'null')
    if (n && typeof n === 'object' && 'last' in n) {
      delete n.last
      return JSON.stringify(n)
    }
  } catch {
    /* as it is */
  }
  return names
}
const NAMES = 'smd-station-names'

/** This device's settings as a link to `base` (the site's address). Compressed: a shorter link is an easier QR code. */
export async function settingsLink(base: string): Promise<string> {
  const s = Object.fromEntries(SETTINGS.flatMap((k) => (localStorage.getItem(k) === null ? [] : [[k, localStorage.getItem(k)!]])))
  if (NAMES in s) s[NAMES] = withoutLast(s[NAMES])!
  const packed = await new Response(new Response(JSON.stringify(s)).body!.pipeThrough(new CompressionStream('deflate'))).arrayBuffer()
  return `${base}${LINK}${toB64url(new Uint8Array(packed))}`
}

// Real settings unpack to a few KB: a link that unpacks past this is a zip bomb, stopped before it fills the memory.
const MAX_UNPACKED = 64 * 1024

async function unpack(bytes: Uint8Array<ArrayBuffer>): Promise<string | null> {
  const reader = new Response(bytes).body!.pipeThrough(new DecompressionStream('deflate')).getReader()
  const text = new TextDecoder()
  let out = ''
  let size = 0
  for (let r = await reader.read(); !r.done; r = await reader.read()) {
    size += r.value.length
    if (size > MAX_UNPACKED) {
      void reader.cancel()
      return null
    }
    out += text.decode(r.value, { stream: true })
  }
  return out + text.decode()
}

/** The settings a link's «#…» carries, or null when it is broken or carries anything but the settings. */
export async function readSettingsLink(hash: string): Promise<Settings | null> {
  try {
    const text = await unpack(fromB64url(hash.slice(LINK.length)))
    if (text === null) return null
    const s = JSON.parse(text)
    const ok = typeof s === 'object' && s !== null && !Array.isArray(s) && Object.entries(s).every(([k, v]) => SETTINGS.includes(k) && typeof v === 'string')
    return ok ? s : null
  } catch {
    return null
  }
}

/** The question before applying a link: what it replaces here, and what it unsets because the other device never set it. */
export function settingsQuestion(s: Settings, get: (key: string) => string | null): string {
  const list = (keys: string[]) => keys.map((k) => WHAT[k]).join(', ')
  const here = (k: string) => (k === NAMES ? withoutLast(get(k)) : get(k))
  const replaced = SETTINGS.filter((k) => k in s && s[k] !== here(k))
  const unset = SETTINGS.filter((k) => !(k in s) && get(k) !== null)
  const what = [
    ...(replaced.length ? [tr`Замінить: ${list(replaced)}.`] : []),
    ...(unset.length ? [tr`Скине до початкових, як на тому пристрої: ${list(unset)}.`] : []),
  ]
  return [tr`Застосувати налаштування з іншого пристрою?`, ...(what.length ? what : [tr`Тут уже такі самі — нічого не зміниться.`]), tr`Історія лишиться.`].join('\n')
}

/** This device's settings become the link's: one the other device has not set is unset here too. */
export function applySettings(s: Settings) {
  for (const k of SETTINGS) if (k in s) localStorage.setItem(k, s[k])
  else localStorage.removeItem(k)
}
