import { expect, it } from 'vitest'
import { seat, tableView } from '../testView'
import { diffEvents } from './events'

const types = (...args: Parameters<typeof diffEvents>) => diffEvents(...args).map((e) => e.type)
const open = [{ attack: '8S', defence: null }]

it('первый показ стола молчит', () => {
  expect(diffEvents(null, tableView())).toEqual([])
})

it('атака: кто положил карту и что теперь моя очередь', () => {
  const next = tableView({ table: open, seats: [seat('а', { canThrow: true, cardCount: 5 }), seat('я'), seat('в')] })
  expect(diffEvents(tableView(), next)).toEqual([{ type: 'attack', seat: 'а' }, { type: 'your-turn' }])
})

it('защита козырем отличается от обычной', () => {
  const prev = tableView({ table: open })
  expect(diffEvents(prev, tableView({ table: [{ attack: '8S', defence: '7H' }] }))).toEqual([{ type: 'beat', seat: 'я', trump: true }])
  expect(diffEvents(prev, tableView({ table: [{ attack: '8S', defence: '9S' }] }))).toEqual([{ type: 'beat', seat: 'я', trump: false }])
})

it('беру и пас', () => {
  const prev = tableView({ table: open })
  expect(diffEvents(prev, tableView({ table: open, taking: true }))).toEqual([{ type: 'take', seat: 'я' }])
  const passed = tableView({ table: open, seats: [seat('а', { passed: true }), seat('я'), seat('в')] })
  expect(diffEvents(prev, passed)).toEqual([{ type: 'pass', seat: 'а' }])
})

it('конец кона: бито или забрали', () => {
  const beaten = [{ attack: '8S', defence: '9S' }]
  expect(types(tableView({ table: beaten }), tableView({ lastBout: beaten }))).toContain('beaten')
  expect(types(tableView({ table: open, taking: true }), tableView({ lastBout: open }))).toContain('taken')
})

it('мой ход с пустым столом', () => {
  expect(types(tableView({ attackerId: 'в', defenderId: 'а' }), tableView({ attackerId: 'я', defenderId: 'в' }))).toEqual(['your-turn'])
})

it('новая партия и новый игрок', () => {
  const lobby = tableView({ phase: 'LOBBY', seats: [seat('я')], attackerId: null, defenderId: null })
  expect(types(lobby, { ...lobby, seats: [seat('я'), seat('в')] })).toEqual(['join'])
  expect(types(lobby, tableView())).toEqual(['deal'])
})

it('итог: проигрыш, выход без карт и ничья', () => {
  const end = { phase: 'FINISHED' as const, attackerId: null, defenderId: null }
  const meOut = [seat('а'), seat('я', { out: true }), seat('в')]
  expect(types(tableView(), tableView({ ...end, loserId: 'я' }))).toEqual(['lose'])
  expect(types(tableView(), tableView({ ...end, loserId: 'в', seats: meOut }))).toEqual(['win', 'end'])
  expect(types(tableView(), tableView({ seats: meOut, attackerId: 'а', defenderId: 'в' }))).toEqual(['win'])
  expect(types(tableView({ seats: meOut }), tableView({ ...end, loserId: 'в', seats: meOut }))).toEqual(['end'])
  expect(types(tableView(), tableView({ ...end, loserId: null, seats: meOut }))).toEqual(['draw'])
})
