import { onScopeDispose, reactive, readonly } from 'vue'
import type { Card } from '../game/cards'

/** Меньший сдвиг считаем нажатием: палец никогда не стоит на месте */
const THRESHOLD = 7
/** Приподнимаем карту над пальцем, иначе её под ним не видно */
const TOUCH_LIFT = 36
/** Сколько ждать ответа сервера, прежде чем вернуть карту в руку */
const HOLD_LIMIT = 1_500

interface Options {
  /** Карта сдвинулась: rect её нынешнее место на экране */
  move(card: Card, rect: DOMRect): void
  /** Карту отпустили. true: ход отправлен, подержать карту на месте до ответа */
  drop(card: Card, rect: DOMRect): boolean
  tap(card: Card): void
}

/** Перетаскивание карты пальцем или мышью. Ведёт одну карту за раз */
export function useCardDrag(options: Options) {
  const state = reactive({ card: null as Card | null, x: 0, y: 0, held: false })
  let start: { id: number; card: Card; x: number; y: number; lift: number; rect: DOMRect } | null = null
  let timer: ReturnType<typeof setTimeout> | undefined

  function reset() {
    clearTimeout(timer)
    start = null
    state.card = null
    state.held = false
  }

  const rectNow = () => new DOMRect(start!.rect.x + state.x, start!.rect.y + state.y, start!.rect.width, start!.rect.height)

  function down(e: PointerEvent, card: Card) {
    if (start || state.held || e.button !== 0) return
    const slot = e.currentTarget as HTMLElement
    const rect = (slot.querySelector('.card') ?? slot).getBoundingClientRect()
    start = { id: e.pointerId, card, x: e.clientX, y: e.clientY, lift: e.pointerType === 'mouse' ? 0 : TOUCH_LIFT, rect }
    // Палец уйдёт с карты, а события должны приходить ей
    slot.setPointerCapture?.(e.pointerId)
  }

  function move(e: PointerEvent) {
    if (!start || start.id !== e.pointerId) return
    const dx = e.clientX - start.x
    const dy = e.clientY - start.y
    if (!state.card && Math.hypot(dx, dy) < THRESHOLD) return
    state.card = start.card
    state.x = dx
    state.y = dy - start.lift
    options.move(start.card, rectNow())
  }

  function up(e: PointerEvent) {
    if (!start || start.id !== e.pointerId) return
    const { card } = start
    if (!state.card) {
      reset()
      options.tap(card)
      return
    }
    const sent = options.drop(card, rectNow())
    if (!sent) return reset()
    start = null
    state.held = true
    timer = setTimeout(reset, HOLD_LIMIT)
  }

  function cancel(e: PointerEvent) {
    if (start?.id === e.pointerId) reset()
  }

  /** Рука изменилась: если нашей карты в ней больше нет, вести нечего */
  function keepOnly(hand: Card[]) {
    const card = state.card ?? start?.card
    if (card && !hand.includes(card)) reset()
  }

  onScopeDispose(() => clearTimeout(timer))
  return { state: readonly(state), down, move, up, cancel, keepOnly }
}

/** На какой из карт лежит перетаскиваемая: та, которую она закрывает больше, но хотя бы на пятую часть */
export function mostCovered(rect: DOMRect, cards: { card: Card; rect: DOMRect }[]): Card | null {
  let best: Card | null = null
  let bestArea = (rect.width * rect.height) / 5
  for (const other of cards) {
    const width = Math.min(rect.right, other.rect.right) - Math.max(rect.left, other.rect.left)
    const height = Math.min(rect.bottom, other.rect.bottom) - Math.max(rect.top, other.rect.top)
    if (width <= 0 || height <= 0 || width * height < bestArea) continue
    bestArea = width * height
    best = other.card
  }
  return best
}
