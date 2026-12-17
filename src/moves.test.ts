import { describe, expect, it } from 'vitest'
import { cardClick, isPlayable } from './moves'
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

describe('какие карты можно сыграть', () => {
  const can = (over: Parameters<typeof tableView>[0], target: string | null = null) => {
    const view = tableView(over)
    return view.hand.filter((c) => isPlayable(view, c, target))
  }
  const hand = ['7S', '9S', '9D', '6H']

  it('атакующий начинает любой, остальные ждут', () => {
    expect(can({ you: 'а', hand })).toEqual(hand)
    expect(can({ you: 'в', hand })).toEqual([])
    expect(can({ hand })).toEqual([])
  })

  it('подкидывают достоинства со стола', () => {
    const table = [{ attack: '8S', defence: '9C' }]
    expect(can({ you: 'в', hand, table })).toEqual(['9S', '9D'])
    expect(can({ you: 'г', hand, table })).toEqual([])
  })

  it('отбиваются тем, что бьёт хотя бы одну карту или выбранную', () => {
    const table = [{ attack: '8S', defence: null }, { attack: '8D', defence: null }]
    expect(can({ hand, table })).toEqual(['9S', '9D', '6H'])
    expect(can({ hand, table }, '8D')).toEqual(['9D', '6H'])
    expect(can({ hand, table, taking: true })).toEqual([])
  })

  it('после конца партии ничего', () => {
    expect(can({ phase: 'FINISHED', hand, attackerId: null, defenderId: null })).toEqual([])
  })
})
