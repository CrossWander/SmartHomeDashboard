// The pictures of a calm day: what edit mode offers. A new one is a Scene and a line here.
import { cat } from './cat'
import type { Scene } from './draw'
import { house } from './house'
import { wires } from './wires'

/** stays: a part of it is over the bars of the chart too. */
export type Picture = { id: string; title: string; about: string; scene?: Scene; stays?: boolean }
export const PICTURES: Picture[] = [
  { id: 'house', title: 'Дім', about: 'вікно — година, небо за часом доби', scene: house },
  { id: 'cat', title: 'Кіт під лампою', about: 'спить, поки є світло, без нього сідає на стовпчик', scene: cat, stays: true },
  { id: 'wires', title: 'Птахи на дротах', about: 'поки є світло, по дротах біжать вогники', scene: wires },
  { id: 'none', title: 'Без картинки', about: 'графік і тоді, коли відключень немає' },
]
