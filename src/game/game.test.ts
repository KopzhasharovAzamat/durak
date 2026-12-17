import { describe, expect, it } from 'vitest'
import { allCards, beats, shuffledDeck, suitOf, type Card } from './cards'
import { applyMove, IllegalMove, newGame, throwers, type GameState, type Move } from './game'

/** Партия в заданном положении. По умолчанию козырь H, атакует первый, отбивается второй. */
function game(hands: Record<string, Card[]>, over: Partial<GameState> = {}): GameState {
  const players = Object.keys(hands)
  return {
    players, hands, deck: [], trumpCard: '6H', table: [], discard: [],
    attacker: players[0]!, defender: players[1]!, taking: false, passed: [], out: [],
    firstBout: false, lastBout: null, over: false, loser: null, ...over,
  }
}

function play(state: GameState, ...moves: [string, Move][]): GameState {
  return moves.reduce((s, [player, move]) => applyMove(s, player, move), state)
}

const attack = (card: Card): Move => ({ type: 'attack', card })
const beat = (target: Card, card: Card): Move => ({ type: 'beat', target, card })
const take: Move = { type: 'take' }
const pass: Move = { type: 'pass' }

function expectIllegal(state: GameState, player: string, move: Move) {
  const before = structuredClone(state)
  expect(() => applyMove(state, player, move)).toThrow(IllegalMove)
  expect(state).toEqual(before)
}

describe('раздача', () => {
  it.each([2, 3, 4, 5, 6])('%i игроков получают по 6 карт', (n) => {
    const players = Array.from({ length: n }, (_, i) => `p${i}`)
    const deck = shuffledDeck()
    const s = newGame(players, deck)
    for (const p of players) expect(s.hands[p]).toHaveLength(6)
    expect(s.deck).toHaveLength(36 - 6 * n)
    expect(s.trumpCard).toBe(deck[35])
    expect(s.firstBout).toBe(true)
  })

  it.each([1, 7])('%i игроков: отказ', (n) => {
    expect(() => newGame(Array.from({ length: n }, (_, i) => `p${i}`), shuffledDeck())).toThrow()
  })

  function deckStartingWith(start: Card[], last: Card): Card[] {
    return [...start, ...allCards().filter((c) => !start.includes(c) && c !== last), last]
  }

  it('начинает младший козырь', () => {
    const a = ['6S', '7S', '8S', '9S', '10S', '9H']
    const b = ['6C', '7C', '8C', '9C', '10C', '7H']
    const s = newGame(['a', 'b'], deckStartingWith([...a, ...b], 'AH'))
    expect([s.attacker, s.defender]).toEqual(['b', 'a'])
  })

  it('без козырей на руках начинает первый игрок', () => {
    const a = ['6S', '7S', '8S', '9S', '10S', 'JS']
    const b = ['6C', '7C', '8C', '9C', '10C', 'JC']
    const s = newGame(['a', 'b'], deckStartingWith([...a, ...b], 'AH'))
    expect([s.attacker, s.defender]).toEqual(['a', 'b'])
  })
})

describe('атака', () => {
  const four = () => game({
    a: ['7S', '8S', 'KS'], b: ['9S', 'QC', 'KC', 'AC'], c: ['7D', '9D', 'AD'], d: ['7C', '9C', 'AS'],
  })

  it('первую карту кладёт только атакующий', () => {
    expectIllegal(four(), 'c', attack('7D'))
    expect(applyMove(four(), 'a', attack('7S')).table).toEqual([{ attack: '7S', defence: null }])
  })

  it('подкидывают только соседи отбивающегося', () => {
    const s = play(four(), ['a', attack('7S')])
    expect([...throwers(s)].sort()).toEqual(['a', 'c'])
    expect(applyMove(s, 'c', attack('7D')).table).toHaveLength(2)
    expectIllegal(s, 'd', attack('7C'))
    expectIllegal(s, 'b', attack('9S'))
  })

  it('вдвоём подкидывает один атакующий', () => {
    expect(throwers(game({ a: ['7S'], b: ['8S'] }))).toEqual(['a'])
  })

  it('соседом считается следующий невышедший', () => {
    const s = game({ a: ['7S'], b: ['8S'], c: [], d: ['9S'] }, { out: ['c'] })
    expect([...throwers(s)].sort()).toEqual(['a', 'd'])
  })

  it('подкидывать можно только достоинства со стола, включая карты защиты', () => {
    const s = play(four(), ['a', attack('7S')])
    expectIllegal(s, 'a', attack('KS'))
    expectIllegal(s, 'c', attack('9D'))
    const beaten = play(s, ['b', beat('7S', '9S')])
    expect(applyMove(beaten, 'c', attack('9D')).table).toHaveLength(2)
  })

  it('карты не из руки отклоняются', () => {
    expectIllegal(four(), 'a', attack('AD'))
  })

  it('повтор той же карты отклоняется', () => {
    expectIllegal(play(four(), ['a', attack('7S')]), 'a', attack('7S'))
  })

  it('небитых карт не больше, чем карт у отбивающегося', () => {
    const s = play(game({ a: ['7S', '7D', 'AS'], b: ['QC'], c: ['AC', 'KC'] }), ['a', attack('7S')])
    expectIllegal(s, 'a', attack('7D'))
  })

  const almostFull = (pairs: number, firstBout: boolean) => game(
    { a: ['10S', '10D', 'AS'], b: ['JC', 'QC', 'KC'], c: ['AC', 'AD'] },
    {
      firstBout,
      table: [
        { attack: '6S', defence: '10C' }, { attack: '6D', defence: '8D' }, { attack: '6C', defence: '7C' },
        { attack: '8S', defence: '9S' }, { attack: '7S', defence: 'JS' },
      ].slice(0, pairs),
    },
  )

  it('в первом коне не больше 5 карт', () => {
    const s = play(almostFull(4, true), ['a', attack('10S')])
    expect(s.table).toHaveLength(5)
    expectIllegal(s, 'a', attack('10D'))
  })

  it('дальше не больше 6 карт', () => {
    const s = play(almostFull(5, false), ['a', attack('10S')])
    expect(s.table).toHaveLength(6)
    expectIllegal(s, 'a', attack('10D'))
  })
})

describe('защита', () => {
  const s = () => play(
    game({ a: ['7S', '8S', 'AD'], b: ['6S', '9S', '10S', 'KD'], c: ['10C', 'AC'] }),
    ['a', attack('7S')],
  )

  it('бьёт карту', () => {
    const next = applyMove(s(), 'b', beat('7S', '9S'))
    expect(next.table).toEqual([{ attack: '7S', defence: '9S' }])
    expect(next.hands.b).toEqual(['6S', '10S', 'KD'])
  })

  it('отклоняет чужого, слабую карту, карту не из руки и карту не со стола', () => {
    expectIllegal(s(), 'c', beat('7S', '10C'))
    expectIllegal(s(), 'b', beat('7S', '6S'))
    expectIllegal(s(), 'b', beat('7S', 'KD'))
    expectIllegal(s(), 'b', beat('7S', 'AS'))
    expectIllegal(s(), 'b', beat('8S', '9S'))
  })

  it('уже битую карту второй раз не бьют', () => {
    expectIllegal(play(s(), ['b', beat('7S', '9S')]), 'b', beat('7S', '10S'))
  })
})

describe('беру и пас', () => {
  const start = () => game({
    a: ['7S', '9D', 'AD'], b: ['9S', 'QC', 'KC'], c: ['7D', '9C', 'AC'], d: ['8C', '8D'],
  })

  it('беру нельзя при пустом столе, когда всё бито и не своё', () => {
    expectIllegal(start(), 'b', take)
    expectIllegal(play(start(), ['a', attack('7S')], ['b', beat('7S', '9S')]), 'b', take)
    expectIllegal(play(start(), ['a', attack('7S')]), 'a', take)
  })

  it('после беру можно подкинуть, но нельзя бить и брать ещё раз', () => {
    const s = play(start(), ['a', attack('7S')], ['b', take])
    expect(applyMove(s, 'c', attack('7D')).table).toHaveLength(2)
    expectIllegal(s, 'b', beat('7S', '9S'))
    expectIllegal(s, 'b', take)
  })

  it('пас нельзя при пустом столе, при небитых картах и не соседям', () => {
    expectIllegal(start(), 'a', pass)
    expectIllegal(play(start(), ['a', attack('7S')]), 'a', pass)
    const beaten = play(start(), ['a', attack('7S')], ['b', beat('7S', '9S')])
    expectIllegal(beaten, 'b', pass)
    expectIllegal(beaten, 'd', pass)
    expectIllegal(play(beaten, ['a', pass]), 'a', pass)
  })

  it('новая карта атаки и защиты сбрасывает пасы', () => {
    const passed = play(start(), ['a', attack('7S')], ['b', beat('7S', '9S')], ['a', pass])
    expect(passed.passed).toEqual(['a'])
    expect(applyMove(passed, 'c', attack('9C')).passed).toEqual([])
    const beforeBeat = { ...play(start(), ['a', attack('7S')]), passed: ['a'] }
    expect(applyMove(beforeBeat, 'b', beat('7S', '9S')).passed).toEqual([])
  })

  it('спасовавший может передумать и подкинуть', () => {
    const passed = play(start(), ['a', attack('7S')], ['b', beat('7S', '9S')], ['a', pass])
    expect(applyMove(passed, 'a', attack('9D')).table).toHaveLength(2)
  })
})

describe('конец кона', () => {
  const start = () => game({
    a: ['7S', 'AD'], b: ['9S', 'QC', 'KC'], c: ['8C', 'AC'], d: ['8D', 'AS'],
  }, { firstBout: true })

  it('отбился: карты в отбой, ходит отбившийся', () => {
    const s = play(start(), ['a', attack('7S')], ['b', beat('7S', '9S')], ['a', pass], ['c', pass])
    expect(s.table).toEqual([])
    expect([...s.discard].sort()).toEqual(['7S', '9S'])
    expect([s.attacker, s.defender, s.passed, s.firstBout]).toEqual(['b', 'c', [], false])
  })

  it('взял: карты со стола у него, ходит следующий', () => {
    const s = play(start(), ['a', attack('7S')], ['b', take], ['a', pass], ['c', pass])
    expect([...s.hands.b!].sort()).toEqual(['7S', '9S', 'KC', 'QC'])
    expect([s.attacker, s.defender, s.taking, s.discard]).toEqual(['c', 'd', false, []])
  })

  it('вдвоём взявший пропускает ход', () => {
    const s = play(game({ a: ['7S', 'AD'], b: ['9S', 'QC'] }), ['a', attack('7S')], ['b', take], ['a', pass])
    expect([s.attacker, s.defender]).toEqual(['a', 'b'])
  })

  it('последнюю карту колоды добирает атакующий', () => {
    const s = play({ ...start(), deck: ['10D'] }, ['a', attack('7S')], ['b', beat('7S', '9S')], ['a', pass], ['c', pass])
    expect(s.hands.a).toEqual(['AD', '10D'])
    expect(s.hands.b).toHaveLength(2)
  })

  it('добор до 6 по кругу, отбивающийся последним', () => {
    const deck = ['6S', '8S', '10S', 'JS', 'QS', '6C', '7C', '9C', '10C', '6D', '7D', '9D', '10D', 'JD', '6H']
    const s = play({ ...start(), deck }, ['a', attack('7S')], ['b', beat('7S', '9S')], ['a', pass], ['c', pass])
    expect(s.hands.a).toEqual(['AD', '6S', '8S', '10S', 'JS', 'QS'])
    expect(s.hands.c).toEqual(['8C', 'AC', '6C', '7C', '9C', '10C'])
    expect(s.hands.d).toEqual(['8D', 'AS', '6D', '7D', '9D', '10D'])
    expect(s.hands.b).toEqual(['QC', 'KC', 'JD', '6H'])
    expect(s.deck).toEqual([])
  })

  it('у подкидывающих кончились карты: кон закрыт без паса', () => {
    const beaten = play(game({ a: ['7S'], b: ['9S', 'QC'], c: ['8C'], d: ['AC'] }, { hands: { a: ['7S'], b: ['9S', 'QC'], c: [], d: ['AC'] }, out: ['c'] }),
      ['a', attack('7S')], ['b', beat('7S', '9S')], ['d', pass])
    expect(beaten.table).toEqual([])
    const taken = play(game({ a: ['7S'], b: ['9S', 'QC'] }), ['a', attack('7S')], ['b', take])
    expect(taken.table).toEqual([])
    expect([taken.over, taken.loser]).toEqual([true, 'b'])
  })

  it('отбивающийся побил последней картой: кон закрыт сразу', () => {
    const s = play(game({ a: ['7S', '9D'], b: ['9S'], c: ['9C', 'AC'] }), ['a', attack('7S')], ['b', beat('7S', '9S')])
    expect(s.table).toEqual([])
    expect(s.out).toEqual(['b'])
    expect([s.attacker, s.defender]).toEqual(['c', 'a'])
  })

  it.each([[true, 4], [false, 5]])('бита последняя карта лимита (первый кон: %s): кон закрыт сразу', (firstBout, pairs) => {
    const table = [
      { attack: '6S', defence: '10C' }, { attack: '6D', defence: '8D' }, { attack: '6C', defence: '7C' },
      { attack: '8S', defence: '9S' }, { attack: '7S', defence: 'JS' },
    ].slice(0, pairs)
    const s = play(game({ a: ['10S', '10D', 'AS'], b: ['QS', 'QC', 'KC'], c: ['AC', 'AD'] }, { firstBout, table }),
      ['a', attack('10S')], ['b', beat('10S', 'QS')])
    expect(s.table).toEqual([])
    expect(s.attacker).toBe('b')
  })

  it('взял, а следующий вышел: ходит следующий невышедший', () => {
    const s = play(game({ a: ['7S', 'AD'], b: ['9S', 'QC'], c: [], d: ['AS', '8D'] }, { out: ['c'] }),
      ['a', attack('7S')], ['b', take], ['a', pass], ['d', pass])
    expect([s.attacker, s.defender]).toEqual(['d', 'a'])
  })
})

describe('прошлый кон', () => {
  it('виден целиком, если закрылся сразу после последней карты', () => {
    const s = play(game({ a: ['7S', '9D'], b: ['9S'], c: ['9C', 'AC'] }), ['a', attack('7S')], ['b', beat('7S', '9S')])
    expect(s.table).toEqual([])
    expect(s.lastBout).toEqual([{ attack: '7S', defence: '9S' }])
  })

  it('забывается с первой картой нового кона', () => {
    const s = game({ a: ['7S', 'AD'], b: ['9S', 'QC'] }, { lastBout: [{ attack: '6S', defence: '8S' }] })
    expect(applyMove(s, 'a', attack('7S')).lastBout).toBeNull()
  })
})

describe('конец партии', () => {
  it('остался один с картами: он дурак, ходить больше нельзя', () => {
    const s = play(game({ a: ['7S'], b: ['9S', 'QC'] }), ['a', attack('7S')], ['b', beat('7S', '9S')])
    expect([s.over, s.loser, s.out]).toEqual([true, 'b', ['a']])
    expectIllegal(s, 'b', attack('QC'))
  })

  it('карт нет ни у кого: ничья', () => {
    const s = play(game({ a: ['7S'], b: ['9S'] }), ['a', attack('7S')], ['b', beat('7S', '9S')])
    expect([s.over, s.loser]).toEqual([true, null])
  })
})

describe('случайные партии', () => {
  function random(seed: number) {
    return () => {
      seed = (seed + 0x6d2b79f5) | 0
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
  }

  it('200 партий доходят до конца, карты не теряются и не двоятся', () => {
    const full = [...allCards()].sort().join()
    for (let seed = 1; seed <= 200; seed++) {
      const rnd = random(seed)
      const deck = allCards().map((c) => [rnd(), c] as const).sort((x, y) => x[0] - y[0]).map(([, c]) => c)
      let s = newGame(Array.from({ length: 2 + (seed % 5) }, (_, i) => `p${i}`), deck)
      const trump = suitOf(s.trumpCard)
      let steps = 0
      while (!s.over) {
        const candidates: [string, Move][] = []
        for (const p of s.players) {
          candidates.push([p, take], [p, pass])
          for (const c of s.hands[p]!) {
            candidates.push([p, attack(c)])
            for (const t of s.table) if (beats(c, t.attack, trump)) candidates.push([p, beat(t.attack, c)])
          }
        }
        // Пробуем ходы в случайном порядке до первого допустимого
        let next: GameState | null = null
        while (!next && candidates.length > 0) {
          const [[p, m]] = candidates.splice(Math.floor(rnd() * candidates.length), 1) as [[string, Move]]
          try { next = applyMove(s, p, m) } catch (e) { if (!(e instanceof IllegalMove)) throw e }
        }
        if (!next) throw new Error(`партия ${seed} зависла`)
        s = next
        const cards = [...Object.values(s.hands).flat(), ...s.deck, ...s.discard,
          ...s.table.flatMap((t) => (t.defence ? [t.attack, t.defence] : [t.attack]))]
        if (cards.sort().join() !== full) throw new Error(`партия ${seed}: карты потерялись`)
        if (++steps >= 5000) throw new Error(`партия ${seed} бесконечна`)
      }
    }
  }, 120_000)
})
