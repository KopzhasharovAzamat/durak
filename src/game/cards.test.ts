import { describe, expect, it } from 'vitest'
import { allCards, beats, isCard, rankOf, shuffledDeck, suitOf } from './cards'

describe('карты', () => {
  it.each([
    ['7S', '6S', true, 'старшая бьёт младшую той же масти'],
    ['6S', '7S', false, 'младшая не бьёт старшую'],
    ['6H', 'AS', true, 'козырь бьёт любую некозырную'],
    ['AS', '6H', false, 'некозырная не бьёт козырь'],
    ['KD', '6S', false, 'чужая масть не бьёт'],
    ['10S', '9S', true, 'десятка старше девятки'],
    ['JS', '10S', true, 'валет старше десятки'],
  ])('%s против %s при козыре H: %s (%s)', (card, other, expected) => {
    expect(beats(card, other, 'H')).toBe(expected)
  })

  it('разбирает код карты', () => {
    expect([suitOf('10H'), rankOf('10H')]).toEqual(['H', '10'])
  })

  it('в перемешанной колоде те же 36 разных карт', () => {
    const deck = shuffledDeck()
    expect(deck).toHaveLength(36)
    expect([...deck].sort()).toEqual([...allCards()].sort())
    expect(new Set(deck).size).toBe(36)
  })

  it('колода каждый раз в новом порядке', () => {
    expect(shuffledDeck()).not.toEqual(shuffledDeck())
  })

  it('отличает карту от мусора', () => {
    expect(isCard('10H')).toBe(true)
    for (const bad of ['5H', '10X', '', null, 7, {}]) expect(isCard(bad)).toBe(false)
  })
})
