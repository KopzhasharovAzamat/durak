export type Suit = 'S' | 'C' | 'D' | 'H'
/** Достоинство и масть: "6S", "10H", "AD" */
export type Card = string

const SUITS: Suit[] = ['S', 'C', 'D', 'H']
const RANKS = ['6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A']
const ALL: Card[] = SUITS.flatMap((suit) => RANKS.map((rank) => rank + suit))

export function allCards(): Card[] {
  return [...ALL]
}

export function isCard(x: unknown): x is Card {
  return typeof x === 'string' && ALL.includes(x)
}

export function suitOf(card: Card): Suit {
  return card.slice(-1) as Suit
}

export function rankOf(card: Card): string {
  return card.slice(0, -1)
}

export function rankValue(card: Card): number {
  return RANKS.indexOf(rankOf(card))
}

export function beats(card: Card, other: Card, trump: Suit): boolean {
  if (suitOf(card) === suitOf(other)) return rankValue(card) > rankValue(other)
  return suitOf(card) === trump
}

/** Равномерное целое от 0 до max - 1 */
function randomInt(max: number): number {
  const limit = Math.floor(2 ** 32 / max) * max
  const buffer = new Uint32Array(1)
  do crypto.getRandomValues(buffer)
  while (buffer[0]! >= limit)
  return buffer[0]! % max
}

export function shuffledDeck(): Card[] {
  const deck = allCards()
  for (let i = deck.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    ;[deck[i], deck[j]] = [deck[j]!, deck[i]!]
  }
  return deck
}
