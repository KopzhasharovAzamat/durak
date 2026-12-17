import { isCard, type Card } from '../game/cards'
import type { Move, TablePair } from '../game/game'

export type Action = Move | { type: 'start' } | { type: 'stop' } | { type: 'kick'; playerId: string }

export type ClientMessage = { type: 'join'; nick?: string; token?: string } | Action

export type ServerMessage =
  | { type: 'joined'; playerId: string; token: string }
  | { type: 'state'; view: TableView }
  | { type: 'error'; code: 'NEED_NICK' | 'REJECTED' | 'REPLACED' | 'KICKED' | 'TABLE_NOT_FOUND'; message: string }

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

const ID_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789'
/** Без I, L, O, 0 и 1: их путают, когда диктуют или переписывают */
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
const CODE_LENGTH = 5

export function randomId(length: number, alphabet = ID_ALPHABET): string {
  const limit = 256 - (256 % alphabet.length)
  let id = ''
  while (id.length < length) {
    const [byte] = crypto.getRandomValues(new Uint8Array(1))
    // Лишний хвост отбрасываем, чтобы все символы были равновероятны
    if (byte! < limit) id += alphabet[byte! % alphabet.length]
  }
  return id
}

export const newTableId = () => randomId(CODE_LENGTH, CODE_ALPHABET)

const LOOKALIKES: Record<string, string> = {
  А: 'A', В: 'B', Е: 'E', К: 'K', М: 'M', Н: 'H', Р: 'P', С: 'C', Т: 'T', У: 'Y', Х: 'X',
}

/** Код, введённый человеком: другой регистр, пробелы, русская раскладка. null, если это не код */
export function normalizeCode(raw: string): string | null {
  const code = [...raw.toUpperCase().replace(/[\s-]/g, '')].map((c) => LOOKALIKES[c] ?? c).join('')
  return code.length === CODE_LENGTH && [...code].every((c) => CODE_ALPHABET.includes(c)) ? code : null
}
