import { describe, expect, it } from 'vitest'
import { dropCard, isPlayable } from './moves'
import { tableView } from './testView'

const open = (...cards: string[]) => cards.map((attack) => ({ attack, defence: null }))

describe('карту бросили на стол', () => {
  const beat = (target: string, card: string) => ({ action: { type: 'beat', target, card } })
  const hint = { hint: expect.any(String) }

  it('атака: куда именно бросили, неважно', () => {
    expect(dropCard(tableView({ you: 'а' }), '7S', null)).toEqual({ action: { type: 'attack', card: '7S' } })
    const thrown = tableView({ you: 'в', table: open('7C', '8C') })
    expect(dropCard(thrown, '7S', '8C')).toEqual({ action: { type: 'attack', card: '7S' } })
  })

  it('бьёт ту карту, на которую положили', () => {
    expect(dropCard(tableView({ table: open('6S', '8S') }), '9S', '8S')).toEqual(beat('8S', '9S'))
  })

  it('мимо карт: цель ясна, только если она одна', () => {
    expect(dropCard(tableView({ table: open('6S', '8C') }), '7S', null)).toEqual(beat('6S', '7S'))
    expect(dropCard(tableView({ table: open('6S', '8S') }), '9S', null)).toEqual(hint)
  })

  it('на карту, которую не бьёт, хода нет, даже если рядом есть подходящая', () => {
    expect(dropCard(tableView({ table: open('6S', '8C') }), '7S', '8C')).toEqual(hint)
  })

  it('невозможный ход объясняется подсказкой', () => {
    expect(dropCard(tableView(), '7S', null)).toEqual(hint)
    expect(dropCard(tableView({ table: open('6S'), taking: true }), '7S', '6S')).toEqual(hint)
    expect(dropCard(tableView({ you: 'в' }), '7S', null)).toEqual(hint)
    expect(dropCard(tableView({ you: 'в', table: open('KC') }), '7S', null)).toEqual(hint)
  })
})

describe('какие карты можно сыграть', () => {
  const can = (over: Parameters<typeof tableView>[0]) => {
    const view = tableView(over)
    return view.hand.filter((c) => isPlayable(view, c))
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

  it('отбиваются тем, что бьёт хотя бы одну карту', () => {
    const table = [{ attack: '8S', defence: null }, { attack: '8D', defence: null }]
    expect(can({ hand, table })).toEqual(['9S', '9D', '6H'])
    expect(can({ hand, table, taking: true })).toEqual([])
  })

  it('после конца партии ничего', () => {
    expect(can({ phase: 'FINISHED', hand, attackerId: null, defenderId: null })).toEqual([])
  })
})
