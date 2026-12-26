// The six tiles of the detailed station page: the charge, for how long, what comes in, goes out, the sockets, the grid.
import { storedKWh, type BatteryDraw } from '../devices/core/energy'
import { attentionOf } from '../devices/core/health'
import { returnMoment } from '../devices/core/powerReturn'
import { formatDuration, headline, runwayOf } from '../devices/core/runway'
import { CAPACITY_WH, dcOutW } from '../devices/fossibot/energy'
import type { Settings, Status } from '../devices/fossibot/protocol'
import { num, tr } from '../i18n/tr'

/** warm: goes out of the battery now. */
export type Tile = { label: string; value: string; sub: string; warn?: boolean; warm?: boolean }
/**
 * status — the latest decoded status; settings — the settings block, null until the first one arrives; stale — the link
 * is down, so the schedule time is not compared with old numbers; draw — what the battery really gives over the last 30
 * minutes, when it is counted; asOf — when the numbers were read.
 */
export type TilesOf = { status: Status; settings: Settings | null; stale?: boolean; draw?: BatteryDraw | null; asOf?: number | null }

const LONG = 48 * 60
const trim = (v: number) => num(Math.round(v * 10) / 10)

function remain(p: TilesOf, now: number): Tile {
  const r = runwayOf(p.status, now)
  const h = headline(r, now)
  if (r.kind === 'idle' || !h) return { label: tr`Залишок часу`, value: '—', sub: tr`не розряджається` }
  const charging = r.kind === 'charging'
  const min = charging ? r.minutesToFull : r.minutesLeft
  const limit = charging ? (p.settings?.chargeLimit ?? 100) : (p.settings?.dischargeLimit ?? 10)
  // headline gives "15:20" or "завтра 09:40", and "понад 2 доби" past two days.
  return {
    label: charging ? (limit < 100 ? tr`До межі заряду` : tr`До повного заряду`) : tr`Залишок часу`,
    value: formatDuration(min),
    sub: `${min > LONG ? h.value : tr`до ${h.value}`} · ${charging ? tr`ціль ${trim(limit)} %` : tr`поріг ${trim(limit)} %`}`,
  }
}

function outSub(s: Status, plain: boolean): string {
  const usb = `USB ${trim([...s.usbA, ...s.usbC].reduce((a, b) => a + b, 0))}`
  const ac = s.outputs.ac ? (plain ? tr`розетки ${s.acOutW}` : `AC ${s.acOutW}`) : plain ? tr`розетки вимк.` : tr`AC вимк.`
  if (!s.outputs.dc) return [ac, usb].join(' · ')
  return [...(s.outputs.ac ? [ac] : []), `12 V ≈${dcOutW(s)}`, usb].join(' · ')
}

/** plain: «мережа», «сонце», «розетки» instead of AC and DC. */
export function detailTiles(p: TilesOf, plain = false): Tile[] {
  const s = p.status
  const now = p.asOf ?? Date.now() // old numbers: their time left runs from when they were read
  const sockets = plain ? tr`Розетки` : tr`AC-вихід`
  return [
    { label: tr`Заряд`, value: `${trim(s.soc)} %`, sub: `${num(storedKWh(s.soc, CAPACITY_WH), 2)} / ${num(CAPACITY_WH / 1000, 2)} kWh`, warn: attentionOf(s, p.settings, Date.now(), p.stale ? null : returnMoment(Date.now())) !== null },
    remain(p, now),
    { label: tr`Вхід`, value: `${s.inTotal} W`, sub: plain ? tr`мережа ${s.acIn} · сонце ${s.dcIn}` : `AC ${s.acIn} · DC ${s.dcIn}` },
    { label: tr`Вихід`, value: `${s.outTotal} W`, sub: outSub(s, plain), warm: plain && !p.stale && s.outTotal > 0 && runwayOf(s, now).kind === 'discharging' },
    s.outputs.ac
      ? { label: sockets, value: `${num(s.acOutV, 1)} V`, sub: `${num(s.acOutHz, 1)} Hz` }
      : { label: sockets, value: tr`вимк.`, sub: tr`розетки вимкнено` },
    // The mockup's "Власне споживання" has no register: it is counted from the charge, and only without the grid,
    // so during an outage it takes the grid tile, which would only say «немає».
    s.gridHz > 0
      ? { label: tr`Мережа`, value: `${num(s.gridV, 1)} V`, sub: `${num(s.gridHz, 1)} Hz` }
      : p.draw && !p.stale
        ? { label: tr`Власне споживання`, value: `~${p.draw.lossW} W`, sub: tr`з батареї ~${p.draw.fromBatteryW} W` }
        : { label: tr`Мережа`, value: tr`немає¦мережа`, sub: tr`світла немає` },
  ]
}
