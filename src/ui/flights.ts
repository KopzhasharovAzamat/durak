import type { TableView } from '../table/protocol'
import { whoPlayed } from './events'

/** Где что лежало до перерисовки. Ключи берутся из data-fly */
export type Snapshot = Map<string, { rect: DOMRect; node: HTMLElement }>

const EASE = 'cubic-bezier(.2,.8,.25,1)'
const allowed = () =>
  typeof Element.prototype.animate === 'function' && !matchMedia('(prefers-reduced-motion: reduce)').matches

export function snapshot(root: HTMLElement): Snapshot {
  const map: Snapshot = new Map()
  if (!allowed()) return map
  for (const node of root.querySelectorAll<HTMLElement>('[data-fly]'))
    map.set(node.dataset.fly!, { rect: node.getBoundingClientRect(), node })
  return map
}

const shift = (from: DOMRect, to: DOMRect) =>
  `translate(${from.x + from.width / 2 - to.x - to.width / 2}px, ${from.y + from.height / 2 - to.y - to.height / 2}px)`

/** Настоящая карта прилетает на своё место */
function arrive(el: HTMLElement, from: DOMRect, delay: number, spin: number) {
  const to = el.getBoundingClientRect()
  const move = shift(from, to)
  const short = spin === 0
  el.animate(
    [
      { transform: `${move} rotate(${spin}deg) scale(${from.width / to.width})`, zIndex: 5 },
      ...(short ? [] : [{ transform: `${move} rotate(${spin}deg) scale(${from.width / to.width})`, offset: 0.01, zIndex: 5 }]),
      { transform: 'none', zIndex: 5 },
    ],
    { duration: short ? 220 : 340, delay, easing: EASE, fill: 'backwards' },
  )
}

/** Копия карты улетает и исчезает */
function leave(node: HTMLElement, from: DOMRect, to: DOMRect, delay: number, spin: number) {
  const ghost = node.cloneNode(true) as HTMLElement
  ghost.removeAttribute('data-fly')
  ghost.classList.add('ghost')
  Object.assign(ghost.style, { left: `${from.x}px`, top: `${from.y}px`, width: `${from.width}px` })
  document.body.append(ghost)
  const flight = ghost.animate(
    [
      { transform: 'none', opacity: 1 },
      { transform: `${shift(to, from)} rotate(${spin}deg) scale(.6)`, opacity: 1, offset: 0.85 },
      { transform: `${shift(to, from)} rotate(${spin}deg) scale(.5)`, opacity: 0 },
    ],
    { duration: 480, delay, easing: 'cubic-bezier(.5,0,.3,1)', fill: 'both' },
  )
  const remove = () => ghost.remove()
  flight.finished.then(remove, remove)
}

/** Разводит карты между старым и новым положением. Вызывать после перерисовки */
export function animateChange(root: HTMLElement, before: Snapshot, prev: TableView | null, next: TableView) {
  if (!allowed()) return
  const after = new Map<string, HTMLElement>()
  for (const el of root.querySelectorAll<HTMLElement>('[data-fly]')) after.set(el.dataset.fly!, el)
  const rectOf = (key: string) => after.get(key)?.getBoundingClientRect() ?? before.get(key)?.rect
  const deck = rectOf('deck')
  const onTable = new Set(next.table.flatMap((p) => [p.attack, p.defence]))
  const attacks = new Set(next.table.map((p) => p.attack))
  const player = prev && whoPlayed(prev, next)

  // Сначала читаем и анимируем прибывающих, чтобы раздача шла по одной карте
  let drawn = 0
  for (const [key, el] of after) {
    if (!key.startsWith('card:')) continue
    const card = key.slice(5)
    const was = before.get(key)
    if (was) {
      const now = el.getBoundingClientRect()
      if (Math.abs(now.x - was.rect.x) + Math.abs(now.y - was.rect.y) > 2) arrive(el, was.rect, 0, 0)
    } else if (onTable.has(card)) {
      const from = rectOf(`seat:${attacks.has(card) ? (player ?? next.attackerId) : next.defenderId}`)
      if (from) arrive(el, from, 0, attacks.has(card) ? -50 : 40)
    } else if (deck) arrive(el, deck, 70 * drawn++, -20)
  }
  if (!prev) return

  // Со стола: взявшему или в отбой
  const to = prev.taking ? rectOf(`seat:${prev.defenderId}`) : rectOf('discard')
  let i = 0
  if (to && next.table.length === 0 && next.phase !== 'LOBBY')
    for (const [key, { rect, node }] of before)
      if (key.startsWith('card:') && !after.has(key)) leave(node, rect, to, 35 * i++, prev.taking ? 25 : 160)

  // Соперники добирают из колоды рубашкой вверх
  const back = after.get('deck')?.querySelector<HTMLElement>('.back')
  if (!back || !deck || (next.deckSize >= prev.deckSize && prev.phase === 'PLAYING')) return
  const had = new Map(prev.phase === 'PLAYING' ? prev.seats.map((s) => [s.id, s.cardCount]) : [])
  for (const s of next.seats) {
    const seat = after.get(`seat:${s.id}`)
    if (s.id === next.you || !seat) continue
    const count = Math.min(6, s.cardCount - (had.get(s.id) ?? 0))
    for (let n = 0; n < count; n++) leave(back, deck, seat.getBoundingClientRect(), 70 * n, 30)
  }
}
