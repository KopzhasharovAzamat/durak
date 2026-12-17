import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { effectScope, nextTick, shallowRef } from 'vue'
import type { TableView } from '../table/protocol'
import { tableView } from '../testView'
import { useStagedView } from './stage'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

function stage(first: TableView) {
  const real = shallowRef<TableView | null>(first)
  const shown = effectScope().run(() => useStagedView(real))!
  return { real, shown }
}
const open = [{ attack: '8S', defence: null }]
const bout = [{ attack: '8S', defence: '9S' }]

it('обычное изменение видно сразу', () => {
  const { real, shown } = stage(tableView())
  real.value = tableView({ table: open })
  expect(shown.value).toBe(real.value)
})

it('последняя карта кона задерживается на столе, потом показан итог', () => {
  const { real, shown } = stage(tableView({ table: open, hand: ['9S', 'AH'] }))
  real.value = tableView({ table: [], lastBout: bout, hand: ['AH', 'KD'], attackerId: 'я' })
  expect(shown.value).toMatchObject({ table: bout, hand: ['AH'], attackerId: 'а' })
  vi.advanceTimersByTime(900)
  expect(shown.value).toBe(real.value)
})

it('если весь кон уже был виден, задержки нет', () => {
  const { real, shown } = stage(tableView({ table: bout }))
  real.value = tableView({ lastBout: bout })
  expect(shown.value).toBe(real.value)
})

it('состояния, пришедшие за время задержки, не теряются', async () => {
  const { real, shown } = stage(tableView({ table: open }))
  real.value = tableView({ lastBout: bout })
  real.value = tableView({ table: [{ attack: '6C', defence: null }] })
  expect(shown.value!.table).toEqual(bout)
  vi.advanceTimersByTime(900)
  await nextTick()
  expect(shown.value).toBe(real.value)
})

it('завершение партии создателем видно сразу, даже во время задержки', () => {
  const { real, shown } = stage(tableView({ table: open }))
  real.value = tableView({ lastBout: bout })
  real.value = tableView({ phase: 'LOBBY' })
  expect(shown.value!.phase).toBe('LOBBY')
})
