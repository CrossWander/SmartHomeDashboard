// Every brand the site can read. A new brand: its driver goes into DRIVERS and its Status and Settings
// into the unions — the compiler then points at each page that shows one brand's own fields.
import { fossibotF2400 } from './fossibot/driver'
import type { Settings, Status } from './fossibot/protocol'

export const DRIVERS = [fossibotF2400]
export type AnyStatus = Status
export type AnySettings = Settings
