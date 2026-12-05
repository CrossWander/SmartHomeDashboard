// The browser tab and the installed app's icon say the charge without opening the page.
import { watchEffect } from 'vue'
import type { ConnState, Station } from './station'
import type { Reading } from './types'

const APP = 'Дім'

/** "91 % · −393 W · Дім": the charge and what the battery gains (+) or loses (−); old numbers are left out. */
export function titleOf(s: Reading | null, state: ConnState): string {
  if (!s || state !== 'connected') return APP
  const net = Math.round(s.inTotal - s.outTotal)
  const w = Math.abs(net) < 5 ? '' : ` · ${net > 0 ? '+' : '−'}${Math.abs(net)} W`
  return `${Math.round(s.soc)} %${w} · ${APP}`
}

/** The number on the installed app's icon: the charge while connected. */
export const badgeOf = (s: Reading | null, state: ConnState): number | null => (s && state === 'connected' ? Math.round(s.soc) : null)

/** Keeps the title and the badge on the station shown. The badge shows only for the installed app, where the browser has one. */
export function watchTitle(station: () => Station) {
  let shown: number | null | undefined
  watchEffect(() => {
    const st = station()
    document.title = titleOf(st.status.value, st.state.value)
    const n = badgeOf(st.status.value, st.state.value)
    if (n === shown || !('setAppBadge' in navigator)) return
    shown = n
    void (n === null ? navigator.clearAppBadge() : navigator.setAppBadge(n)).catch(() => {})
  })
}
