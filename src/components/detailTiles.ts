// The six tiles of the detailed station page: the charge, for how long, what comes in, goes out, the sockets, the grid.
import { storedKWh, type BatteryDraw } from '../devices/core/energy'
import { attentionOf } from '../devices/core/health'
import { returnMoment } from '../devices/core/powerReturn'
import { formatDuration, headline, runwayOf } from '../devices/core/runway'
import { CAPACITY_WH, dcOutW } from '../devices/fossibot/energy'
import type { Settings, Status } from '../devices/fossibot/protocol'

/** warm: goes out of the battery now. */
export type Tile = { label: string; value: string; sub: string; warn?: boolean; warm?: boolean }
/**
 * status — the latest decoded status; settings — the settings block, null until the first one arrives; stale — the link
 * is down, so the schedule time is not compared with old numbers; draw — what the battery really gives over the last 30
 * minutes, when it is counted; asOf — when the numbers were read.
 */
export type TilesOf = { status: Status; settings: Settings | null; stale?: boolean; draw?: BatteryDraw | null; asOf?: number | null }

const LONG = 48 * 60
const dec = (v: number, digits: number) => v.toFixed(digits).replace('.', ',')
const trim = (v: number) => String(Math.round(v * 10) / 10).replace('.', ',')

function remain(p: TilesOf, now: number): Tile {
  const r = runwayOf(p.status, now)
  const h = headline(r, now)
  if (r.kind === 'idle' || !h) return { label: 'Залишок часу', value: '—', sub: 'не розряджається' }
  const charging = r.kind === 'charging'
  const min = charging ? r.minutesToFull : r.minutesLeft
  const limit = charging ? (p.settings?.chargeLimit ?? 100) : (p.settings?.dischargeLimit ?? 10)
  // headline gives "15:20" or "завтра 09:40", and "понад 2 доби" past two days.
  return {
    label: charging ? (limit < 100 ? 'До межі заряду' : 'До повного заряду') : 'Залишок часу',
    value: formatDuration(min),
    sub: `${min > LONG ? h.value : `до ${h.value}`} · ${charging ? 'ціль' : 'поріг'} ${trim(limit)} %`,
  }
}

function outSub(s: Status, plain: boolean): string {
  const usb = `USB ${trim([...s.usbA, ...s.usbC].reduce((a, b) => a + b, 0))}`
  const sockets = plain ? 'розетки' : 'AC'
  const ac = s.outputs.ac ? `${sockets} ${s.acOutW}` : `${sockets} вимк.`
  if (!s.outputs.dc) return [ac, usb].join(' · ')
  return [...(s.outputs.ac ? [ac] : []), `12 V ≈${dcOutW(s)}`, usb].join(' · ')
}

/** plain: «мережа», «сонце», «розетки» instead of AC and DC. */
export function detailTiles(p: TilesOf, plain = false): Tile[] {
  const s = p.status
  const now = p.asOf ?? Date.now() // old numbers: their time left runs from when they were read
  const sockets = plain ? 'Розетки' : 'AC-вихід'
  return [
    { label: 'Заряд', value: `${trim(s.soc)} %`, sub: `${dec(storedKWh(s.soc, CAPACITY_WH), 2)} / ${dec(CAPACITY_WH / 1000, 2)} kWh`, warn: attentionOf(s, p.settings, Date.now(), p.stale ? null : returnMoment(Date.now())) !== null },
    remain(p, now),
    { label: 'Вхід', value: `${s.inTotal} W`, sub: plain ? `мережа ${s.acIn} · сонце ${s.dcIn}` : `AC ${s.acIn} · DC ${s.dcIn}` },
    { label: 'Вихід', value: `${s.outTotal} W`, sub: outSub(s, plain), warm: plain && !p.stale && s.outTotal > 0 && runwayOf(s, now).kind === 'discharging' },
    s.outputs.ac
      ? { label: sockets, value: `${dec(s.acOutV, 1)} V`, sub: `${dec(s.acOutHz, 1)} Hz` }
      : { label: sockets, value: 'вимк.', sub: 'розетки вимкнено' },
    // The mockup's "Власне споживання" has no register: it is counted from the charge, and only without the grid,
    // so during an outage it takes the grid tile, which would only say «немає».
    s.gridHz > 0
      ? { label: 'Мережа', value: `${dec(s.gridV, 1)} V`, sub: `${dec(s.gridHz, 1)} Hz` }
      : p.draw && !p.stale
        ? { label: 'Власне споживання', value: `~${p.draw.lossW} W`, sub: `з батареї ~${p.draw.fromBatteryW} W` }
        : { label: 'Мережа', value: 'немає', sub: 'світла немає' },
  ]
}
