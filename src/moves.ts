import type { Card } from './game/cards'
import type { Action, TableView } from './table/protocol'

/** Что значит нажатие на карту в руке. null: сначала нужно выбрать, какую карту бить */
export function cardClick(view: TableView, card: Card, selectedTarget: Card | null): Action | null {
  if (view.you !== view.defenderId) return { type: 'attack', card }
  const open = view.table.filter((pair) => !pair.defence).map((pair) => pair.attack)
  const target = open.length === 1 ? open[0] : open.find((c) => c === selectedTarget)
  return target ? { type: 'beat', target, card } : null
}
