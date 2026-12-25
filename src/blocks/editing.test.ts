import { afterEach, beforeEach, describe, expect, test } from 'vitest'
import { SKINS } from '../skins/skins'
import { DEFAULT_LOOK, look } from '../skins/look'
import { canReset, canUndo, change, draft, editing, rebase, resetEditing, startEditing, stopEditing, undo } from './editing'
import { layouts, move, remove, type Placed } from './layout'

const CLASSIC = { ...DEFAULT_LOOK, skin: 'classic' as const }
const mine: Placed[] = [{ block: 'devices', width: 6, x: 0 }, { block: 'now', width: 6, x: 6, h: 14 }]
const ids = () => draft.value.map((p) => p.block)

describe('the draft of a screen', () => {
  beforeEach(() => {
    look.value = CLASSIC
    layouts.value = { v: 2 }
  })
  afterEach(() => {
    stopEditing(false)
    layouts.value = { v: 2 }
    look.value = DEFAULT_LOOK
  })

  test('k tells the blocks apart, at the start it is the index', () => {
    startEditing('home')
    expect(editing.value).toBe('home')
    expect(draft.value.map((p) => p.k)).toEqual([0, 1, 2, 3])
    change(move(draft.value, 3, 0))
    expect(draft.value.map((p) => p.k)).toEqual([3, 0, 1, 2])
  })

  test('Готово without a step saves nothing', () => {
    startEditing('home')
    stopEditing(true)
    expect(layouts.value).toEqual({ v: 2 })
    expect(editing.value).toBe(null)
    // The same after steps that were all taken back.
    startEditing('home')
    change(remove(draft.value, 0))
    undo()
    stopEditing(true)
    expect(layouts.value).toEqual({ v: 2 })
  })

  test('a change that is the same list is no step', () => {
    startEditing('home')
    change(draft.value)
    expect(canUndo.value).toBe(false)
  })

  test('Крок назад walks back to the start', () => {
    startEditing('home')
    expect(canUndo.value).toBe(false)
    const start = ids()
    change(remove(draft.value, 0))
    change(move(draft.value, 0, 2))
    expect(ids()).toEqual(['schedule', 'devices', 'attention'])
    undo()
    expect(ids()).toEqual(['attention', 'schedule', 'devices'])
    expect(canUndo.value).toBe(true)
    undo()
    expect(ids()).toEqual(start)
    expect(canUndo.value).toBe(false)
    undo()
    expect(ids()).toEqual(start)
  })

  test('a new entry starts with no steps of the last one', () => {
    startEditing('home')
    change(remove(draft.value, 0))
    stopEditing(false)
    startEditing('home')
    expect(canUndo.value).toBe(false)
    expect(draft.value).toHaveLength(4)
  })

  test('Готово keeps the draft; k and nothing else of it stays out of storage', () => {
    layouts.value = { v: 2, home: mine }
    startEditing('home')
    change(move(draft.value, 0, 1))
    stopEditing(true)
    expect(layouts.value.home).toEqual([mine[1], mine[0]])
  })

  test('Повернути як було is a step: the skin’s blocks, and Крок назад brings mine back', () => {
    layouts.value = { v: 2, home: mine }
    startEditing('home')
    expect(canReset.value).toBe(true)
    resetEditing()
    expect(editing.value).toBe('home')
    expect(ids()).toEqual(['now', 'attention', 'schedule', 'devices'])
    expect(canReset.value).toBe(false)
    undo()
    expect(ids()).toEqual(['devices', 'now'])
    expect(canReset.value).toBe(true)
  })

  test('Скасувати after a reset keeps the user’s layout', () => {
    layouts.value = { v: 2, home: mine }
    startEditing('home')
    resetEditing()
    stopEditing(false)
    expect(layouts.value.home).toEqual(mine)
  })

  test('Готово right after a reset drops the saved layout, both skins draw their own', () => {
    layouts.value = { v: 2, home: mine, station: mine }
    startEditing('home')
    resetEditing()
    rebase(draft.value.map((p) => ({ ...p, x: 0 }))) // the places it is drawn at do not make it the user's
    stopEditing(true)
    expect(layouts.value).toEqual({ v: 2, station: mine })
    look.value = { ...DEFAULT_LOOK, skin: 'halcyon' }
    startEditing('home')
    expect(ids()).toEqual(SKINS.halcyon.defaults.home!.map((p) => p.block))
  })

  test('a change after a reset is saved as the user’s', () => {
    layouts.value = { v: 2, home: mine }
    startEditing('home')
    resetEditing()
    change(remove(draft.value, 0))
    stopEditing(true)
    expect(layouts.value.home?.map((p) => p.block)).toEqual(['attention', 'schedule', 'devices'])
  })

  test('a screen that is as the skin made it has nothing to put back', () => {
    startEditing('home')
    expect(canReset.value).toBe(false)
    resetEditing()
    expect(canUndo.value).toBe(false)
  })

  test('rebase is no step', () => {
    startEditing('home')
    rebase(draft.value.map((p) => ({ ...p, x: 0 })))
    expect(canUndo.value).toBe(false)
    expect(draft.value[0].x).toBe(0)
    stopEditing(true)
    expect(layouts.value).toEqual({ v: 2 })
    // A step back goes to the places it was given, not to the list before them.
    startEditing('home')
    rebase(draft.value.map((p) => ({ ...p, x: 0 })))
    change(remove(draft.value, 0))
    undo()
    expect(draft.value.map((p) => p.x)).toEqual([0, 0, 0, 0])
  })
})
