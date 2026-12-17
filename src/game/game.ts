import { beats, rankOf, rankValue, suitOf, type Card } from './cards'

const HAND_SIZE = 6
const FIRST_BOUT_LIMIT = 5
const BOUT_LIMIT = 6

export interface TablePair {
  attack: Card
  defence: Card | null
}

/** Обычный объект без методов: его можно сохранить в JSON и прочитать обратно */
export interface GameState {
  players: string[]
  hands: Record<string, Card[]>
  deck: Card[]
  trumpCard: Card
  table: TablePair[]
  discard: Card[]
  attacker: string
  defender: string
  taking: boolean
  passed: string[]
  out: string[]
  firstBout: boolean
  /** Карты только что закрытого кона: иначе никто не увидит последнюю */
  lastBout: TablePair[] | null
  over: boolean
  loser: string | null
}

export type Move =
  | { type: 'attack'; card: Card }
  | { type: 'beat'; target: Card; card: Card }
  | { type: 'take' }
  | { type: 'pass' }

export class IllegalMove extends Error {}

export function newGame(players: string[], deck: Card[]): GameState {
  if (players.length < 2 || players.length > 6) throw new Error('Играть могут от 2 до 6 игроков')
  const hands: Record<string, Card[]> = {}
  players.forEach((p, i) => (hands[p] = deck.slice(i * HAND_SIZE, (i + 1) * HAND_SIZE)))
  const trumpCard = deck[deck.length - 1]!
  const state: GameState = {
    players: [...players],
    hands,
    deck: deck.slice(players.length * HAND_SIZE),
    trumpCard,
    table: [],
    discard: [],
    attacker: lowestTrumpOwner(players, hands, trumpCard),
    defender: '',
    taking: false,
    passed: [],
    out: [],
    firstBout: true,
    lastBout: null,
    over: false,
    loser: null,
  }
  state.defender = nextActive(state, state.attacker)
  return state
}

function lowestTrumpOwner(players: string[], hands: Record<string, Card[]>, trumpCard: Card): string {
  let owner = players[0]!
  let lowest = Infinity
  for (const p of players) {
    for (const card of hands[p]!) {
      if (suitOf(card) === suitOf(trumpCard) && rankValue(card) < lowest) {
        lowest = rankValue(card)
        owner = p
      }
    }
  }
  return owner
}

/** Следующий по кругу, кто ещё не вышел */
function nextActive(state: GameState, from: string): string {
  const { players, out } = state
  const start = players.indexOf(from)
  for (let i = 1; i <= players.length; i++) {
    const p = players[(start + i) % players.length]!
    if (!out.includes(p)) return p
  }
  return from
}

/** Соседи отбивающегося: только они могут подкидывать */
export function throwers(state: GameState): string[] {
  const left = nextActive(state, state.defender)
  return left === state.attacker ? [left] : [state.attacker, left]
}

const allBeaten = (state: GameState) => state.table.every((pair) => pair.defence !== null)

function hasRoom(state: GameState): boolean {
  const limit = state.firstBout ? FIRST_BOUT_LIMIT : BOUT_LIMIT
  const unbeaten = state.table.filter((pair) => pair.defence === null).length
  return state.table.length < limit && unbeaten < state.hands[state.defender]!.length
}

export function applyMove(state: GameState, player: string, move: Move): GameState {
  if (state.over) throw new IllegalMove('Партия уже закончилась')
  if (!state.players.includes(player)) throw new IllegalMove('Ты не участвуешь в этой партии')
  // Через JSON, а не structuredClone: тот не умеет копировать реактивные объекты Vue
  const next = JSON.parse(JSON.stringify(state)) as GameState
  switch (move.type) {
    case 'attack':
      attack(next, player, move.card)
      break
    case 'beat':
      beat(next, player, move.target, move.card)
      break
    case 'take':
      take(next, player)
      break
    case 'pass':
      pass(next, player)
      break
  }
  settleBout(next)
  return next
}

function attack(state: GameState, player: string, card: Card) {
  if (player === state.defender) throw new IllegalMove('Ты отбиваешься')
  if (state.table.length === 0) {
    if (player !== state.attacker) throw new IllegalMove('Сейчас ходит другой игрок')
  } else {
    if (!throwers(state).includes(player)) throw new IllegalMove('Подкидывают только соседи отбивающегося')
    const ranks = state.table.flatMap((pair) => [pair.attack, pair.defence]).map((c) => c && rankOf(c))
    if (!ranks.includes(rankOf(card))) throw new IllegalMove('Такого достоинства нет на столе')
  }
  if (!hasRoom(state)) throw new IllegalMove('Больше подкинуть нельзя')
  removeFromHand(state, player, card)
  state.table.push({ attack: card, defence: null })
  state.lastBout = null
  state.passed = []
}

function beat(state: GameState, player: string, target: Card, card: Card) {
  if (player !== state.defender) throw new IllegalMove('Отбивается другой игрок')
  if (state.taking) throw new IllegalMove('Ты уже берёшь карты')
  const pair = state.table.find((p) => p.attack === target)
  if (!pair) throw new IllegalMove('Этой карты нет на столе')
  if (pair.defence) throw new IllegalMove('Эта карта уже бита')
  if (!beats(card, target, suitOf(state.trumpCard))) throw new IllegalMove('Этой картой не побить')
  removeFromHand(state, player, card)
  pair.defence = card
  state.passed = []
}

function take(state: GameState, player: string) {
  if (player !== state.defender) throw new IllegalMove('Отбивается другой игрок')
  if (state.taking) throw new IllegalMove('Ты уже берёшь карты')
  if (allBeaten(state)) throw new IllegalMove('Брать нечего')
  state.taking = true
}

function pass(state: GameState, player: string) {
  if (state.table.length === 0) throw new IllegalMove('На столе ещё нет карт')
  if (!throwers(state).includes(player)) throw new IllegalMove('Пасуют только соседи отбивающегося')
  if (!state.taking && !allBeaten(state)) throw new IllegalMove('Ещё не всё побито')
  if (state.passed.includes(player)) throw new IllegalMove('Пас уже принят')
  state.passed.push(player)
}

function removeFromHand(state: GameState, player: string, card: Card) {
  const hand = state.hands[player]!
  const index = hand.indexOf(card)
  if (index === -1) throw new IllegalMove('У тебя нет такой карты')
  hand.splice(index, 1)
}

/** Закрывает кон, если подкидывать больше некому или нельзя */
function settleBout(state: GameState) {
  if (state.table.length === 0) return
  if (!state.taking && !allBeaten(state)) return
  const canContinue =
    hasRoom(state) && throwers(state).some((p) => state.hands[p]!.length > 0 && !state.passed.includes(p))
  if (canContinue) return

  const { attacker, defender, taking } = state
  const cards = state.table.flatMap((pair) => (pair.defence ? [pair.attack, pair.defence] : [pair.attack]))
  if (taking) state.hands[defender]!.push(...cards)
  else state.discard.push(...cards)

  drawCards(state, attacker, defender)

  state.lastBout = state.table
  state.table = []
  state.taking = false
  state.passed = []
  state.firstBout = false
  if (state.deck.length === 0) state.out = state.players.filter((p) => state.hands[p]!.length === 0)

  const active = state.players.filter((p) => !state.out.includes(p))
  if (active.length <= 1) {
    state.over = true
    state.loser = active[0] ?? null
    return
  }
  const defenderAttacks = !taking && !state.out.includes(defender)
  state.attacker = defenderAttacks ? defender : nextActive(state, defender)
  state.defender = nextActive(state, state.attacker)
}

/** Сначала атакующий, потом остальные по кругу, отбивающийся последним */
function drawCards(state: GameState, attacker: string, defender: string) {
  const { players } = state
  const start = players.indexOf(attacker)
  const circle = players.map((_, i) => players[(start + i) % players.length]!)
  for (const p of [...circle.filter((p) => p !== defender), defender]) {
    const hand = state.hands[p]!
    while (hand.length < HAND_SIZE && state.deck.length > 0) hand.push(state.deck.shift()!)
  }
}
