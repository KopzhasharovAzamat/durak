import { onScopeDispose, shallowRef, watch, type Ref } from 'vue'
import type { TableView } from '../table/protocol'

/** Сколько держать на столе карту, которая закрыла кон */
const HOLD = 850

const cardsOf = (table: TableView['table']) => table.flatMap((p) => (p.defence ? [p.attack, p.defence] : [p.attack]))

/**
 * Показывает состояния с паузой там, где глаз не успел бы: если кон закрылся последней картой,
 * сервер присылает уже пустой стол, и сначала мы показываем эту карту.
 */
export function useStagedView(real: Ref<TableView | null>): Ref<TableView | null> {
  const shown = shallowRef(real.value)
  let timer: ReturnType<typeof setTimeout> | undefined

  function finish() {
    clearTimeout(timer)
    timer = undefined
    shown.value = real.value
  }

  watch(
    real,
    (next) => {
      if (timer !== undefined && next?.phase !== 'LOBBY') return
      const prev = shown.value
      const bout = next?.table.length === 0 ? next.lastBout : null
      const hidden = bout && prev?.phase === 'PLAYING' && cardsOf(bout).length > cardsOf(prev.table).length
      // Без карт на столе сравнивать не с чем: это подключение посреди партии
      if (!hidden || prev.table.length === 0) return finish()
      const onTable = new Set(cardsOf(bout))
      shown.value = { ...prev, table: bout, hand: prev.hand.filter((c) => !onTable.has(c)) }
      timer = setTimeout(finish, HOLD)
    },
    { flush: 'sync' },
  )
  onScopeDispose(() => clearTimeout(timer))
  return shown
}
