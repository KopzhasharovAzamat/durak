import { suitOf } from '../game/cards'
import type { TableView } from '../table/protocol'

/** Что произошло между двумя состояниями стола. По этим событиям играют звуки и реплики */
export type GameEvent =
  | { type: 'join' | 'deal' | 'beaten' | 'taken' | 'your-turn' | 'win' | 'lose' | 'draw' | 'end' }
  | { type: 'attack' | 'take' | 'pass'; seat: string }
  | { type: 'beat'; seat: string; trump: boolean }

/** Игра ждёт именно меня */
export function needsMe(v: TableView): boolean {
  if (v.phase !== 'PLAYING') return false
  if (v.you === v.attackerId) return v.table.length === 0
  return v.you === v.defenderId && !v.taking && v.table.some((pair) => !pair.defence)
}

const isOut = (v: TableView) => v.seats.some((s) => s.id === v.you && s.out)

/** У кого стало меньше карт: он и положил карту */
export function whoPlayed(prev: TableView, next: TableView): string | null {
  const before = new Map(prev.seats.map((s) => [s.id, s.cardCount]))
  return next.seats.find((s) => s.id !== next.defenderId && s.cardCount < (before.get(s.id) ?? 0))?.id ?? null
}

export function diffEvents(prev: TableView | null, next: TableView): GameEvent[] {
  if (!prev) return []
  const events: GameEvent[] = []
  if (next.phase === 'LOBBY') return next.seats.length > prev.seats.length ? [{ type: 'join' }] : []
  if (next.phase === 'PLAYING' && prev.phase !== 'PLAYING') events.push({ type: 'deal' })

  if (prev.phase === 'PLAYING') {
    const defender = prev.defenderId
    const attacks = new Set(prev.table.map((pair) => pair.attack))
    if (next.table.some((pair) => !attacks.has(pair.attack)))
      events.push({ type: 'attack', seat: whoPlayed(prev, next) ?? next.attackerId ?? '' })
    for (const pair of next.table) {
      const was = prev.table.find((p) => p.attack === pair.attack)
      if (!was || was.defence || !pair.defence) continue
      const trump = !!next.trumpCard && suitOf(pair.defence) === suitOf(next.trumpCard) && suitOf(pair.attack) !== suitOf(pair.defence)
      events.push({ type: 'beat', seat: defender ?? '', trump })
    }
    if (next.taking && !prev.taking) events.push({ type: 'take', seat: defender ?? '' })
    for (const s of next.seats)
      if (s.passed && !prev.seats.find((p) => p.id === s.id)?.passed) events.push({ type: 'pass', seat: s.id })
    if (prev.table.length > 0 && next.table.length === 0) events.push({ type: prev.taking ? 'taken' : 'beaten' })
  }

  if (next.phase === 'FINISHED' && prev.phase === 'PLAYING') {
    if (!next.loserId) events.push({ type: 'draw' })
    else if (next.loserId === next.you) events.push({ type: 'lose' })
    else {
      if (isOut(next) && !isOut(prev)) events.push({ type: 'win' })
      events.push({ type: 'end' })
    }
  } else if (isOut(next) && !isOut(prev)) events.push({ type: 'win' })

  if (needsMe(next) && !needsMe(prev)) events.push({ type: 'your-turn' })
  return events
}
