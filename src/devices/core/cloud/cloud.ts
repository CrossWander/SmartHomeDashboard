// The account: signing in, and keeping this browser and the cloud in step. On opening the site — take what the cloud
// has newer and swap the missing minutes of history; every 5 minutes and when the page is hidden — send what changed
// here and the minutes recorded since. The cloud itself is behind CloudBackend (firebase.ts), loaded only once signed in.
import { ref } from 'vue'
import { dumpDays, isPoint, saveHistory, type Point } from '../history'
import { dayKeyParts, exchangeDays, type CloudDay } from './days'
import { fnv, keyClass, planPull, planPush, type CloudKeys, type Sent } from './sync'
import { tr } from '../../../i18n/tr'

/** The cloud refused this account: the site's cloud is its owner's only. */
export class Denied extends Error {}

/** A station's reading as its registers came, at `t`, and its last minute: what the devices that watch it show. */
export type Live = { t: number; s: number[]; c: number[] | null; p: Point }

export interface CloudApi {
  readKeys(): Promise<CloudKeys>
  writeKey(key: string, v: string, at: number): Promise<void>
  /** The days of history from `fromDay` ("YYYY-MM-DD") on. */
  readDays(fromDay: string): Promise<CloudDay[]>
  /** Adds minutes to a day (made if missing); a minute already there is not doubled. */
  addPoints(key: string, points: Point[]): Promise<void>
  /** Overwrites the station's live document. */
  writeLive(station: string, live: Live): Promise<void>
  /** Calls back with each live document as it changes, the present ones first; returns the unsubscribe. */
  watchLive(cb: (station: string, live: Live) => void): () => void
}
export type CloudUser = { uid: string; email: string }
export interface CloudBackend {
  /** Who is signed in on this browser, once that is known. */
  ready(): Promise<CloudUser | null>
  /** null: the sign-in window was closed. */
  signIn(): Promise<CloudUser | null>
  signOut(): Promise<void>
  api(uid: string): CloudApi
}

/** free: resolves once nothing is being changed on the page, true — it had to wait. A reload would lose the changes. */
type Deps = { recording: () => boolean; reload: () => void; free: () => Promise<boolean> }

const ON = 'smd-cloud-on' // this device signed in: only then is the Firebase code loaded at start
const SENT = 'smd-cloud-sent'
const EMAIL = 'smd-cloud-email' // this device's account, shown in the header before the cloud code has loaded
const RELOADED = 'smd-cloud-reloaded' // sessionStorage: what the page reloaded for this session (reloadFor)
const EVERY = 5 * 60_000
const DAY = 24 * 60 * 60_000
const OWNER_ONLY = tr`Хмара цього сайту — лише для власника.`
/** What went wrong, after the text: the cloud's own word («auth/unauthorized-domain») — tells a setup slip at once —
 *  else the error's words (no answer in 30 s, the browser's storage refusing). */
const why = (e: unknown) => {
  const { code, name, message } = (e ?? {}) as { code?: unknown; name?: unknown; message?: unknown }
  const r = typeof code === 'string' ? code : typeof message !== 'string' || !message ? '' : typeof name === 'string' && name !== 'Error' ? `${name}: ${message}` : message
  return r ? ` ${tr`Причина: ${r}`}` : ''
}

export const cloud = {
  /** off: no Firebase keys for this site; out: not signed in. */
  state: ref<'off' | 'out' | 'syncing' | 'on' | 'error'>('off'),
  email: ref(''),
  synced: ref<number | null>(null),
  error: ref(''),
}

let load: (() => Promise<CloudBackend>) | null = null
let deps: Deps = { recording: () => false, reload: () => {}, free: async () => false }
let backend: CloudBackend | null = null
let loading: Promise<CloudBackend> | null = null
/** The Firebase code, fetched once; a fetch that failed is tried afresh next time. */
const getBackend = () =>
  (loading ??= load!().catch((e) => {
    loading = null
    throw e
  }))
let api: CloudApi | null = null
// The opening sync took the cloud's keys. Until then this device sends no keys of its own — a fresh one would push its
// defaults over the account — and the timer retries the sync whole.
let pulled = false
let daysOwed = false // the last minutes exchange failed: the timer runs the whole sync again, not just a push
let timer: ReturnType<typeof setInterval> | undefined
let retry: ReturnType<typeof setTimeout> | undefined // the start, when the Firebase code or the session did not come up
let queue = new Map<string, Point[]>() // minutes recorded since the last batch, by day key
let sending = false // one send at a time: with no network a write waits, and the next tick must not pile on another
// A live write not answered yet, by station. No timeout on purpose: with no network Firestore keeps every write to send
// later, so that station's minutes after it are skipped until it answers — one stale document each, not a pile.
const liveBusy = new Map<string, CloudApi>()
let unwatch: (() => void) | null = null // the subscription to the live documents, while signed in
let liveHandler: (station: string, live: Live) => void = () => {}
let hideHooked = false
let onlineHooked = false

const WAIT = 30_000
/** With no network Firestore keeps a write and never answers, and a read may wait too: past 30 s it counts as failed. */
function timed<T>(p: Promise<T>): Promise<T> {
  let t: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<never>((_, reject) => (t = setTimeout(() => reject(new Error(tr`хмара не відповіла за 30 с`)), WAIT)))
  return Promise.race([p, late]).finally(() => clearTimeout(t))
}

const pad = (n: number) => String(n).padStart(2, '0')
const dayOf = (t: number) => {
  const d = new Date(t)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function syncedKeys(): Record<string, string> {
  const out: Record<string, string> = {}
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)
    if (k && keyClass(k)) out[k] = localStorage.getItem(k)!
  }
  return out
}
function readSent(): Sent {
  try {
    return JSON.parse(localStorage.getItem(SENT) ?? '{}') ?? {}
  } catch {
    return {}
  }
}

export async function startCloud(loader: (() => Promise<CloudBackend>) | null, d: Deps): Promise<void> {
  load = loader
  deps = d
  if (!load) return void (cloud.state.value = 'off')
  cloud.state.value = 'out'
  await start()
}

async function start() {
  if (localStorage.getItem(ON) !== '1') return
  cloud.state.value = 'syncing'
  cloud.email.value = localStorage.getItem(EMAIL) ?? ''
  const out = () => localStorage.getItem(ON) !== '1' // signed out while the code or the session came up
  try {
    backend ??= await getBackend()
    const user = await backend.ready()
    if (out()) return void (await backend.signOut())
    if (user) await begin(user)
    else forget()
  } catch (e) {
    if (out()) return
    fail(e)
    // Opened with no network: the Firebase code did not load. Try again in 5 minutes; a browser may keep a failed
    // import failed, so once the network is back the page also reloads (once a session).
    clearTimeout(retry)
    retry = setTimeout(() => void start(), EVERY)
    if (!backend && !onlineHooked) globalThis.addEventListener?.('online', () => void deps.free().then(() => reloadFor('online')), { once: true })
    onlineHooked = true
  }
}

export async function signIn(): Promise<void> {
  if (!load) return
  cloud.error.value = ''
  try {
    backend ??= await getBackend()
    const user = await backend.signIn()
    if (!user) return
    localStorage.setItem(ON, '1')
    await begin(user)
  } catch (e) {
    cloud.error.value = tr`Не вдалося увійти — спробуйте ще раз.` + why(e)
  }
}

/** The sign-in button under the pointer or in focus: the Firebase code comes now, so the click opens Google's window at
 *  once — a browser blocks a window opened seconds after the click (a slow tablet's first sign-in). */
export function warmUp(): void {
  if (load && !backend) getBackend().then((b) => void (backend ??= b), () => {})
}

export async function signOut(): Promise<void> {
  // What is still here goes up first, but with no network it would wait: 3 s at most.
  await Promise.race([send().catch(() => {}), new Promise((r) => setTimeout(r, 3000))])
  forget() // first: a send still waiting must find itself signed out when it fails
  cloud.error.value = ''
  await backend?.signOut()
}

/** A minute the station recorded: goes up with the next batch. */
export function pushPoint(station: string, p: Point): void {
  if (!api) return
  const key = `history:${station}:${dayOf(p.t)}`
  queue.set(key, [...(queue.get(key) ?? []), p])
}

/** Who gets the live documents of the account's stations (stations.ts). */
export function onLive(handler: (station: string, live: Live) => void): void {
  liveHandler = handler
}

/** The station's reading of this minute, for the devices watching it: at once, one at a time; a failed one is just missed. */
export function pushLive(station: string, live: Live): void {
  const a = api
  if (!a || !pulled || liveBusy.get(station) === a) return
  liveBusy.set(station, a)
  a.writeLive(station, live)
    .catch((e) => e instanceof Denied && api === a && fail(e))
    .finally(() => liveBusy.get(station) === a && liveBusy.delete(station))
}

async function begin(user: CloudUser) {
  cloud.email.value = user.email
  localStorage.setItem(EMAIL, user.email)
  api = backend!.api(user.uid)
  clearTimeout(retry)
  clearInterval(timer)
  timer = setInterval(() => void (pulled && !daysOwed ? push() : sync()), EVERY)
  if (!hideHooked) globalThis.addEventListener?.('pagehide', () => void push())
  hideHooked = true
  await sync()
}

let syncing: CloudApi | null = null // the 5-minute timer does not start a second one while this one waits
// Every step checks `api` is still the one it started with: signing out meanwhile must not write anything after.
async function sync() {
  const a = api!
  if (syncing === a) return
  syncing = a
  cloud.state.value = 'syncing'
  try {
    // The modules read their keys only on loading: what came in reloads the page at once, before one of them writes
    // its old copy back over it (and that goes up as this device's edit).
    const took = await pullKeys(a)
    if (api !== a) return
    if (took && reloadFor(took)) return done()
    pulled = true
    // One live document that cannot be read (another format) must not stop the ones after it in the snapshot.
    unwatch ??= a.watchLive((station, live) => {
      try {
        liveHandler(station, live)
      } catch {
        /* skipped */
      }
    })
    // The days apart: an IndexedDB that refuses (a full disk) must not keep the settings from going up.
    let days: { changed: boolean; error: unknown } = { changed: false, error: null }
    try {
      days = await swapDays(a)
    } catch (e) {
      days.error = e
    }
    if (days.changed) await deps.free()
    if (api !== a) return
    if (days.changed && reloadFor('days')) return done()
    daysOwed = days.error !== null
    await send()
    if (days.error) throw days.error
    done()
  } catch (e) {
    if (api !== a) return
    fail(e)
  } finally {
    if (syncing === a) syncing = null
  }
}

/**
 * Reloads the page for what came in, unless it already did this session for the same: a value that keeps coming back
 * (a module rewriting it) cannot reload it for ever, while new settings from another device still do.
 */
function reloadFor(what: string): boolean {
  let done: string[] = []
  try {
    done = JSON.parse(sessionStorage.getItem(RELOADED) ?? '[]')
  } catch {
    /* an older page's '1' */
  }
  if (!Array.isArray(done) || done.includes(what)) return false
  sessionStorage.setItem(RELOADED, JSON.stringify([...done, what]))
  deps.reload()
  return true
}

/** Takes the cloud's newer keys; what came in, as a mark for reloadFor ('' for nothing). */
async function pullKeys(a: CloudApi): Promise<string> {
  let cloudKeys: CloudKeys
  do cloudKeys = await timed(a.readKeys())
  while (await deps.free()) // read again after the wait: by then they are old
  if (api !== a) return ''
  const { apply, sent } = planPull(syncedKeys(), readSent(), cloudKeys)
  for (const [k, v] of Object.entries(apply)) localStorage.setItem(k, v)
  localStorage.setItem(SENT, JSON.stringify(sent))
  return Object.keys(apply).length ? `keys:${fnv(JSON.stringify(apply))}` : ''
}

/**
 * Swaps the week's missing minutes of history: whether this browser got any, and the first day that failed to go up. A week back to this minute, not to the
 * day's start: the browser drops older minutes on loading, and taking them again would reload the site every visit.
 */
async function swapDays(a: CloudApi): Promise<{ changed: boolean; error: unknown }> {
  const since = Date.now() - 7 * DAY
  const from = dayOf(since)
  const recent = (points: Point[]) => points.filter((p) => isPoint(p) && p.t >= since)
  const here: Record<string, Point[]> = {}
  for (const [k, v] of Object.entries(await dumpDays('history:'))) {
    const parts = dayKeyParts(k)
    if (parts && parts.day >= from) here[k] = recent(v as Point[])
  }
  // Only the listed stations' days come down: a removed station's, deleted here, would come back (no list stored: all).
  let listed: Set<string> | null = null
  try {
    const l = JSON.parse(localStorage.getItem('smd-stations') ?? 'null')
    if (Array.isArray(l)) listed = new Set(l.map((e) => e?.id))
  } catch {
    /* unreadable: all */
  }
  const there = (await timed(a.readDays(from)))
    .filter((d) => !listed || listed.has(dayKeyParts(d.key)?.station ?? ''))
    .map((d) => ({ ...d, points: recent(d.points) }))
  if (api !== a) return { changed: false, error: null }
  return exchangeDays(
    here,
    there,
    (key, points) => saveHistory(dayKeyParts(key)!.station, points),
    (key, points) => timed(a.addPoints(key, points)),
  )
}

/** The keys changed here (only once the cloud's were taken), then the minutes queued; a failed batch goes back in the queue. */
async function send() {
  const a = api
  if (!a || sending) return
  sending = true
  try {
    if (pulled) {
      const { write, sent } = planPush(syncedKeys(), readSent(), deps.recording(), Date.now())
      for (const w of write) await timed(a.writeKey(w.key, w.v, w.at))
      if (api === a) localStorage.setItem(SENT, JSON.stringify(sent))
    }
    const batch = queue
    queue = new Map()
    for (const [key, points] of batch) {
      try {
        await timed(a.addPoints(key, points))
        batch.delete(key)
      } catch (e) {
        if (api === a) for (const [k, ps] of batch) queue.set(k, [...ps, ...(queue.get(k) ?? [])])
        throw e
      }
    }
  } finally {
    sending = false
  }
}

async function push() {
  const a = api
  if (!a || sending || !pulled) return // signed out, a send still waiting, or the opening sync not through yet
  try {
    await send()
    if (api === a) done()
  } catch (e) {
    if (api === a) fail(e)
  }
}

function done() {
  cloud.state.value = 'on'
  cloud.error.value = ''
  cloud.synced.value = Date.now()
}

function fail(e: unknown) {
  if (e instanceof Denied) {
    void backend?.signOut()
    forget()
    cloud.error.value = OWNER_ONLY
    return
  }
  cloud.state.value = 'error'
  cloud.error.value =
    globalThis.navigator?.onLine === false ? tr`Немає інтернету — синхронізую, коли з’явиться.` : tr`Не вдалося синхронізуватися з хмарою — спробую знову за 5 хв.` + why(e)
}

/** This device stops syncing; what it keeps stays. */
function forget() {
  clearInterval(timer)
  clearTimeout(retry)
  unwatch?.()
  unwatch = null
  api = null
  pulled = false
  daysOwed = false
  queue = new Map()
  localStorage.removeItem(ON)
  localStorage.removeItem(SENT)
  localStorage.removeItem(EMAIL)
  cloud.state.value = 'out'
  cloud.email.value = ''
}
