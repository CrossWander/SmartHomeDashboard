// The stations the site knows and the one the pages show. A station is known by its Bluetooth name
// ("POWER-0084"): it gets it from the first device it connects to, and keeps its own history under it.
import { computed, effectScope, hasInjectionContext, inject, ref, shallowRef, type EffectScope, type InjectionKey } from 'vue'
import { DRIVERS } from '../drivers'
import { watchFactDays } from './actual'
import { dropCapacity, watchCapacity } from './capacity'
import { onLive } from './cloud/cloud'
import { dropStationData } from './history'
import { dropDays, watchDays } from './months'
import { lastStation, setStationName } from './name'
import { watchOwnDraw } from './ownDraw'
import { useSchedule } from './schedule'
import { watchScenarios } from './scenarios'
import { createStation, type Station } from './station'
import { addWear, dropWear, type Wear } from './wear'
import { tr } from '../../i18n/tr'

type Entry = { id: string; driver: string }
type AnyDriver = (typeof DRIVERS)[number]
const LIST = 'smd-stations'
const CURRENT = 'smd-station-current'

function readList(): Entry[] {
  try {
    const v = JSON.parse(localStorage.getItem(LIST) ?? 'null')
    if (Array.isArray(v)) return v.filter((e) => typeof e?.id === 'string' && DRIVERS.some((d) => d.id === e.driver))
  } catch {
    // broken: as if there were none
  }
  // The first visit since stations have a list: the station connected before, if any.
  const last = lastStation()
  return last ? [{ id: last, driver: DRIVERS[0].id }] : []
}
const store = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Storage off or full: the list lasts this visit.
  }
}

function create() {
  // Dev only: /?demo is one fake station, /?demo=2 two.
  const q = import.meta.env.DEV ? new URLSearchParams(globalThis.location?.search).get('demo') : null
  const demo = q === null ? 0 : Math.max(1, Number(q) || 1)

  const list = shallowRef<Station[]>([])
  const fresh = shallowRef<Station | null>(null) // a new station shown while the list is empty
  const currentId = ref<string | null>(null)
  const scopes = new WeakMap<Station, EffectScope>()
  const keys = new WeakMap<Station, number>()
  let made = 0
  let adding: Station | null = null
  // The house's week against the schedule, kept a day at a time (a fake station must not write it).
  if (!demo) effectScope(true).run(() => watchFactDays(() => list.value, () => useSchedule().days.value))

  const save = () => {
    if (demo) return
    store(LIST, JSON.stringify(list.value.map((s) => ({ id: s.id.value, driver: s.driver.id }))))
    store(CURRENT, currentId.value ?? '')
  }

  // A new station joins the list on its first connect, unless the list already has that one.
  function accept(st: Station, ble: string): string | null {
    if (list.value.some((s) => s.id.value === ble)) return tr`Станція ${ble} вже є на головній — відкрийте її там.`
    list.value = [...list.value, st]
    if (fresh.value === st || adding === st) currentId.value = ble
    if (fresh.value === st) fresh.value = null
    queueMicrotask(save) // after the station has taken the name
    return null
  }

  // Each station in a scope of its own: whichever page asks first, the station and its watchers outlive it.
  function make(driver: AnyDriver, id: string | null, adopt = false, i = 0): Station {
    const scope = effectScope(true)
    const st: Station = scope.run(() => {
      const bind = (ble: string) => accept(st, ble)
      const s = demo
        ? createStation(driver, driver.demo!.transport(i), { support: () => 'ok', persist: false, bind })
        : createStation(driver, driver.transport(), { id, adopt, bind })
      watchScenarios(s)
      if (!demo) {
        watchOwnDraw(s) // a fake station must not teach the real ones
        watchCapacity(s)
        watchDays(s)
      }
      return s
    })!
    scopes.set(st, scope)
    keys.set(st, ++made)
    return st
  }
  const drop = (st: Station) => {
    st.disconnect()
    scopes.get(st)?.stop()
  }

  if (demo) {
    const d = DRIVERS[0]
    for (let i = 0; i < demo; i++) {
      const st = make(d, null, false, i)
      st.history.value = d.demo!.history(Date.now(), i)
      st.wear.value = st.history.value.reduce<Wear | null>(addWear, null)
      if (i === 0) fresh.value = st // shown until it has connected
      void st.connect()
    }
  } else {
    // The first station takes what was stored before stations had names.
    list.value = readList().map((e, i) => make(DRIVERS.find((d) => d.id === e.driver)!, e.id, i === 0))
    const saved = localStorage.getItem(CURRENT)
    currentId.value = list.value.some((s) => s.id.value === saved) ? saved : (list.value[0]?.id.value ?? null)
    if (!list.value.length) fresh.value = make(DRIVERS[0], null)
    // An empty list is not stored: synced first, it would take the stations of the account's other devices away.
    if (list.value.length || localStorage.getItem(LIST) !== null) save()
    for (const st of list.value) void st.resume() // the stations connected before, with no picker
    // What another device of the account reads from a station on its Bluetooth.
    onLive((id, l) => list.value.find((s) => s.id.value === id)?.feed(l))
  }

  const current = computed(() => list.value.find((s) => s.id.value === currentId.value) ?? list.value[0] ?? fresh.value!)

  return {
    list,
    current,
    /** Changes only when another station is shown: the pages are drawn anew for it. */
    currentKey: computed(() => keys.get(current.value)),

    select(st: Station) {
      currentId.value = st.id.value
      save()
    },

    /**
     * Opens the browser's device list; the station picked joins the list and is shown.
     * Resolves with null when it joined, otherwise why not ('' when the list was just closed).
     */
    async add(showAll = false): Promise<string | null> {
      const st = (adding = make(DRIVERS[0], null))
      await st.connect(showAll)
      adding = null
      if (st.id.value) return null
      drop(st)
      return st.lastError.value ?? ''
    },

    /** Forgets the station: its name, history, raw registers and battery count. */
    remove(st: Station) {
      drop(st)
      list.value = list.value.filter((s) => s !== st)
      const id = st.id.value
      if (id && !demo) {
        st.unbind() // which device it was too: added again, it is asked about afresh
        void dropStationData(id)
        dropWear(id)
        dropCapacity(id)
        dropDays(id)
        setStationName(id, '')
      }
      if (currentId.value === id) currentId.value = list.value[0]?.id.value ?? null
      if (!list.value.length) fresh.value = make(DRIVERS[0], null)
      save()
    },
  }
}

let registry: ReturnType<typeof create> | undefined

export function useStations() {
  return (registry ??= create())
}

/** A block of one station puts it here (StationScope): the cards inside it show that one, not the current. */
export const STATION: InjectionKey<Station> = Symbol('station')

/** The station the pages show, or the one of the block a card is drawn in. */
export function useStation(): Station {
  return (hasInjectionContext() ? inject(STATION, null) : null) ?? useStations().current.value
}
