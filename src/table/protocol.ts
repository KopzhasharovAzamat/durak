import { isCard, type Card } from '../game/cards'
import type { Move, TablePair } from '../game/game'

export type Action = Move | { type: 'start' } | { type: 'stop' } | { type: 'kick'; playerId: string }

export type ClientMessage = { type: 'join'; nick?: string; token?: string } | Action

export type ServerMessage =
  | { type: 'joined'; playerId: string; token: string }
  | { type: 'state'; view: TableView }
  | { type: 'error'; code: 'NEED_NICK' | 'REJECTED' | 'REPLACED' | 'KICKED'; message: string }

export interface Seat {
  id: string
  nick: string
  connected: boolean
  cardCount: number
  passed: boolean
  out: boolean
  canThrow: boolean
}

/** Стол глазами одного игрока: чужих карт здесь нет */
export interface TableView {
  tableId: string
  phase: 'LOBBY' | 'PLAYING' | 'FINISHED'
  you: string
  hostId: string
  seats: Seat[]
  hand: Card[]
  table: TablePair[]
  trumpCard: Card | null
  deckSize: number
  attackerId: string | null
  defenderId: string | null
  taking: boolean
  lastBout: TablePair[] | null
  loserId: string | null
}

const optionalString = (x: unknown) => x === undefined || typeof x === 'string'

/** Сообщение приходит из чужого браузера, поэтому проверяем всё и берём только известные поля */
export function parseClientMessage(x: unknown): ClientMessage | null {
  if (typeof x !== 'object' || x === null) return null
  const m = x as Record<string, unknown>
  switch (m.type) {
    case 'join': {
      if (!optionalString(m.nick) || !optionalString(m.token)) return null
      const join: ClientMessage = { type: 'join' }
      if (m.nick !== undefined) join.nick = m.nick as string
      if (m.token !== undefined) join.token = m.token as string
      return join
    }
    case 'attack':
      return isCard(m.card) ? { type: 'attack', card: m.card } : null
    case 'beat':
      return isCard(m.card) && isCard(m.target) ? { type: 'beat', target: m.target, card: m.card } : null
    case 'kick':
      return typeof m.playerId === 'string' ? { type: 'kick', playerId: m.playerId } : null
    case 'take':
    case 'pass':
    case 'start':
    case 'stop':
      return { type: m.type }
    default:
      return null
  }
}

export function randomId(length: number): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789'
  let id = ''
  while (id.length < length) {
    const [byte] = crypto.getRandomValues(new Uint8Array(1))
    // 252 делится на 36: так все символы равновероятны
    if (byte! < 252) id += alphabet[byte! % 36]
  }
  return id
}

export const newTableId = () => randomId(10)
