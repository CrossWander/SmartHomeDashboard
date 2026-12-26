// What the battery really gives, and the hint about sockets that cost more than they give: «Потоки енергії» and
// «Текст» say both alike, from one place.
import { computed } from 'vue'
import type { BatteryDraw } from '../devices/core/energy'
import { learned, ownSamples } from '../devices/core/ownDraw'
import { dayClock, usable } from '../devices/core/runway'
import { fossibotF2400 } from '../devices/fossibot/driver'
import { CAPACITY_WH, acOutW } from '../devices/fossibot/energy'
import type { Status } from '../devices/fossibot/protocol'
import { tr } from '../i18n/tr'

// stale: old numbers, nothing is said. draw: over the last 30 minutes; instant: now, from the station's forecast.
export function useDrawLines(p: { status: Status; stale?: boolean; draw?: BatteryDraw | null; instant?: BatteryDraw | null }) {
  // Now, from the forecast, so switching something off shows in a minute; the 30-minute average after it as the check.
  const drawLine = computed(() => {
    const { instant, draw } = p
    const d = instant ?? draw
    if (!d || p.stale) return ''
    const said = tr`З батареї йде ~${d.fromBatteryW} W: ${d.outW} W приладам, ~${d.lossW} W — на саму станцію`
    return !instant ? `${said} ${tr`(за 30 хв)`}` : draw ? `${said}; ${tr`за 30 хв у середньому ~${draw.lossW} W`}` : said
  })
  // Once the site has seen the station run without sockets (ownDraw.ts): how long the charge would last then, with
  // the same appliances. ponytail: their draw is taken as is; a laptop on USB-C may take a little less than its charger.
  const own = computed(() => learned(ownSamples(fossibotF2400.id, false).value))
  const without = computed(() => {
    if (own.value === null) return ''
    const w = p.status.outTotal + own.value
    const minutes = w > 0 ? (usable(p.status) * (p.status.soc / 100) * CAPACITY_WH * 60) / w : Infinity
    const now = Date.now()
    // Past two days a clock would name no day (and nothing drawn has no end at all).
    const until = minutes > 48 * 60 ? tr`понад 2 доби` : tr`приблизно до ${dayClock(new Date(now + minutes * 60_000), now)}`
    return tr`Без розеток вистачило б ${until} (станція без них бере ~${own.value} W).`
  })
  // The station spends on itself half of what the sockets give or more: most of that is the sockets' inverter, so say
  // what to do. Not «more than they give»: at 42–65 W out and ~45–58 W own the two cross every few seconds (live
  // 2026-12-08), and the smoothed draw lags the output, so the hint blinked.
  // ponytail: one threshold, it can still blink at ~2× the own draw (~110 W); hysteresis if a load sits there.
  const idleHint = computed(() => {
    const ac = acOutW(p.status)
    const loss = p.instant?.lossW
    if (p.stale || ac === null || !loss || loss * 2 < ac) return ''
    const now =
      ac < 5
        ? tr`Розетки увімкнені, але нічого не беруть, а станція сама бере ~${loss} W — здебільшого це інвертор розеток.`
        : tr`Розетки віддають ~${ac} W, а станція сама бере ~${loss} W — здебільшого це інвертор розеток.`
    return [now, tr`Що можна, живіть від USB-C чи 12 V, а розетки вимкніть.`, without.value].filter(Boolean).join(' ')
  })
  return { drawLine, idleHint }
}
