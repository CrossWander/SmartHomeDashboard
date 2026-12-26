// The pictures of a calm day: what edit mode offers. A new one is a Scene and a line here.
import { cat } from './cat'
import type { Scene } from './draw'
import { house } from './house'
import { wires } from './wires'
import { tr } from '../../../i18n/tr'

/** stays: a part of it is over the bars of the chart too. */
export type Picture = { id: string; title: string; about: string; scene?: Scene; stays?: boolean }
export const PICTURES: Picture[] = [
  { id: 'house', title: tr`Дім`, about: tr`вікно — година, небо за часом доби`, scene: house },
  { id: 'cat', title: tr`Кіт під лампою`, about: tr`спить, поки є світло, без нього сідає на стовпчик`, scene: cat, stays: true },
  { id: 'wires', title: tr`Птахи на дротах`, about: tr`поки є світло, по дротах біжать вогники`, scene: wires },
  { id: 'none', title: tr`Без картинки`, about: tr`графік і тоді, коли відключень немає` },
]
