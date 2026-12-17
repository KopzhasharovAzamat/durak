import type { Seat, TableView } from './table/protocol'

export const seat = (id: string, over: Partial<Seat> = {}): Seat => ({
  id, nick: id, connected: true, cardCount: 6, passed: false, out: false, canThrow: false, ...over,
})

/** Вид стола для тестов: ты «я», атакует «а», отбиваешься ты */
export const tableView = (over: Partial<TableView> = {}): TableView => ({
  tableId: 'abc', phase: 'PLAYING', you: 'я', hostId: 'а',
  seats: [seat('а', { canThrow: true }), seat('я'), seat('в', { canThrow: true })],
  hand: ['7S', '9S', 'AH'], table: [], trumpCard: '6H', deckSize: 10,
  attackerId: 'а', defenderId: 'я', taking: false, lastBout: null, loserId: null, ...over,
})
