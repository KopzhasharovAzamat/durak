import { beats, rankOf, suitOf, type Card } from './game/cards'
import type { Action, TableView } from './table/protocol'

/** Небитые карты на столе, которые бьёт эта карта */
export function targetsFor(view: TableView, card: Card): Card[] {
  if (view.phase !== 'PLAYING' || view.you !== view.defenderId || view.taking || !view.trumpCard) return []
  const trump = suitOf(view.trumpCard)
  return view.table.filter((pair) => !pair.defence && beats(card, pair.attack, trump)).map((pair) => pair.attack)
}

/** Подсказка для подсветки. Окончательно ход всё равно проверяет сервер */
export function isPlayable(view: TableView, card: Card): boolean {
  if (view.phase !== 'PLAYING') return false
  if (view.you === view.defenderId) return targetsFor(view, card).length > 0
  if (view.table.length === 0) return view.you === view.attackerId
  if (!view.seats.some((s) => s.id === view.you && s.canThrow)) return false
  return view.table.some((p) => rankOf(p.attack) === rankOf(card) || (p.defence && rankOf(p.defence) === rankOf(card)))
}

/** Карту бросили на стол. over: небитая карта, поверх которой её отпустили */
export function dropCard(view: TableView, card: Card, over: Card | null): { action: Action } | { hint: string } {
  if (view.you === view.defenderId) {
    if (view.taking) return { hint: 'Ты уже берёшь карты' }
    if (!view.table.some((pair) => !pair.defence)) return { hint: 'Пока отбиваться не от чего' }
    const targets = targetsFor(view, card)
    if (targets.length === 0) return { hint: 'Этой картой не отбиться' }
    if (over) return targets.includes(over) ? { action: { type: 'beat', target: over, card } } : { hint: 'Эта карта её не бьёт' }
    if (targets.length > 1) return { hint: 'Положи карту на ту, которую бьёшь' }
    return { action: { type: 'beat', target: targets[0]!, card } }
  }
  if (isPlayable(view, card)) return { action: { type: 'attack', card } }
  const canThrow = view.table.length > 0 && view.seats.some((s) => s.id === view.you && s.canThrow)
  return { hint: canThrow ? 'Подкинуть можно только то, что уже есть на столе' : 'Сейчас ходишь не ты' }
}
