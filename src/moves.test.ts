import { expect, it } from 'vitest'
import { cardClick } from './moves'
import { tableView } from './testView'

const open = (...cards: string[]) => cards.map((attack) => ({ attack, defence: null }))

it('не отбивающийся ходит картой', () => {
  expect(cardClick(tableView({ you: 'а' }), '7S', null)).toEqual({ type: 'attack', card: '7S' })
})

it('при одной небитой карте цель выбирается сама', () => {
  const table = [{ attack: '6S', defence: '8S' }, ...open('8C')]
  expect(cardClick(tableView({ table }), 'AH', null)).toEqual({ type: 'beat', target: '8C', card: 'AH' })
})

it('при двух небитых без выбора хода нет', () => {
  expect(cardClick(tableView({ table: open('6S', '8C') }), '7S', null)).toBeNull()
})

it('при двух небитых бьёт выбранную', () => {
  expect(cardClick(tableView({ table: open('6S', '8S') }), '9S', '8S')).toEqual({ type: 'beat', target: '8S', card: '9S' })
})

it('выбор уже битой карты не считается', () => {
  const table = [{ attack: '6S', defence: '7S' }, ...open('8S', '8C')]
  expect(cardClick(tableView({ table }), '9S', '6S')).toBeNull()
})

it('отбиваться нечего: хода нет', () => {
  expect(cardClick(tableView(), '7S', null)).toBeNull()
})
