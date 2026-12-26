// The browser tab and the installed app's icon say the charge without opening the page.
import { watchEffect } from 'vue'
import type { Station } from './station'
import type { Reading } from './types'
import { tr } from '../../i18n/tr'

const APP = tr`Розумний дім`

/** "91 % · −393 W · Розумний дім": the charge and what the battery gains (+) or loses (−); old numbers are left out. */
export function titleOf(s: Reading | null, live: boolean): string {
  if (!s || !live) return APP
  const net = Math.round(s.inTotal - s.outTotal)
  const w = Math.abs(net) < 5 ? '' : ` · ${net > 0 ? '+' : '−'}${Math.abs(net)} W`
  return `${Math.round(s.soc)} %${w} · ${APP}`
}

/** The number on the installed app's icon: the charge while it is current (Bluetooth here or the cloud). */
export const badgeOf = (s: Reading | null, live: boolean): number | null => (s && live ? Math.round(s.soc) : null)

/** Keeps the title and the badge on the station shown. The badge shows only for the installed app, where the browser has one. */
export function watchTitle(station: () => Station) {
  let shown: number | null | undefined
  watchEffect(() => {
    const st = station()
    document.title = titleOf(st.status.value, st.live.value)
    const n = badgeOf(st.status.value, st.live.value)
    if (n === shown || !('setAppBadge' in navigator)) return
    shown = n
    void (n === null ? navigator.clearAppBadge() : navigator.setAppBadge(n)).catch(() => {})
  })
}
