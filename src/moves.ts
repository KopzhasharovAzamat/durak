import { beats, rankOf, suitOf, type Card } from './game/cards'
import type { Action, TableView } from './table/protocol'

/** Что значит нажатие на карту в руке. null: сначала нужно выбрать, какую карту бить */
export function cardClick(view: TableView, card: Card, selectedTarget: Card | null): Action | null {
  if (view.you !== view.defenderId) return { type: 'attack', card }
  const open = view.table.filter((pair) => !pair.defence).map((pair) => pair.attack)
  const target = open.length === 1 ? open[0] : open.find((c) => c === selectedTarget)
  return target ? { type: 'beat', target, card } : null
}

/** Подсказка для подсветки. Окончательно ход всё равно проверяет сервер */
export function isPlayable(view: TableView, card: Card, selectedTarget: Card | null): boolean {
  if (view.phase !== 'PLAYING' || !view.trumpCard) return false
  if (view.you === view.defenderId) {
    if (view.taking) return false
    const trump = suitOf(view.trumpCard)
    return view.table.some(
      (pair) => !pair.defence && (!selectedTarget || pair.attack === selectedTarget) && beats(card, pair.attack, trump),
    )
  }
  if (view.table.length === 0) return view.you === view.attackerId
  if (!view.seats.some((s) => s.id === view.you && s.canThrow)) return false
  return view.table.some((p) => rankOf(p.attack) === rankOf(card) || (p.defence && rankOf(p.defence) === rankOf(card)))
}
