import { beforeEach, describe, expect, it } from 'vitest'
import { suitOf } from '../game/cards'
import { IllegalMove } from '../game/game'
import { newTableId, normalizeCode, parseClientMessage } from './protocol'
import { Table } from './table'

let table: Table
beforeEach(() => (table = Table.create('abc', 'Аня')))

const hostId = () => table.host.id
const view = (id = hostId()) => table.viewFor(id)

describe('вход', () => {
  it('создатель уже сидит за столом', () => {
    expect(view()).toMatchObject({ tableId: 'abc', phase: 'LOBBY', you: hostId(), hostId: hostId(), hand: [] })
    expect(view().seats.map((s) => s.nick)).toEqual(['Аня'])
  })

  it('обрезает пробелы и пускает ник в 20 символов', () => {
    expect(table.join('  Бек ').nick).toBe('Бек')
    expect(table.join('я'.repeat(20)).nick).toHaveLength(20)
  })

  it.each(['', '   ', 'я'.repeat(21)])('отклоняет ник «%s»', (nick) => {
    expect(() => table.join(nick)).toThrow('Ник должен быть от 1 до 20 символов')
  })

  it('отклоняет занятый ник без учёта регистра', () => {
    expect(() => table.join('аНЯ')).toThrow(IllegalMove)
  })

  it('не пускает седьмого', () => {
    for (let i = 2; i <= 6; i++) table.join(`p${i}`)
    expect(() => table.join('p7')).toThrow('За столом уже 6 игроков')
  })

  it('во время партии пускает только своих', () => {
    const bek = table.join('Бек')
    table.act(hostId(), { type: 'start' })
    expect(() => table.join('Вика')).toThrow(IllegalMove)
    expect(table.resume(bek.token)?.id).toBe(bek.id)
    expect(table.resume('чужой')).toBeNull()
  })
})

describe('управление', () => {
  it('начать может только создатель и не в одиночку', () => {
    expect(() => table.act(hostId(), { type: 'start' })).toThrow('Нужно хотя бы 2 игрока')
    const bek = table.join('Бек')
    expect(() => table.act(bek.id, { type: 'start' })).toThrow(IllegalMove)
    table.act(hostId(), { type: 'start' })
    expect(view().phase).toBe('PLAYING')
    expect(view().hand).toHaveLength(6)
    expect(view().seats.map((s) => s.cardCount)).toEqual([6, 6])
    expect(() => table.act(hostId(), { type: 'start' })).toThrow(IllegalMove)
  })

  it('завершить партию может только создатель', () => {
    const bek = table.join('Бек')
    expect(() => table.act(hostId(), { type: 'stop' })).toThrow(IllegalMove)
    table.act(hostId(), { type: 'start' })
    expect(() => table.act(bek.id, { type: 'stop' })).toThrow(IllegalMove)
    table.act(hostId(), { type: 'stop' })
    expect(view()).toMatchObject({ phase: 'LOBBY', hand: [], trumpCard: null, attackerId: null })
  })

  it('убрать игрока может только создатель, вне партии и не себя', () => {
    const bek = table.join('Бек')
    const vika = table.join('Вика')
    expect(() => table.act(bek.id, { type: 'kick', playerId: vika.id })).toThrow(IllegalMove)
    expect(() => table.act(hostId(), { type: 'kick', playerId: hostId() })).toThrow(IllegalMove)
    expect(() => table.act(hostId(), { type: 'kick', playerId: 'нет' })).toThrow(IllegalMove)
    table.act(hostId(), { type: 'start' })
    expect(() => table.act(hostId(), { type: 'kick', playerId: vika.id })).toThrow(IllegalMove)
    table.act(hostId(), { type: 'stop' })
    table.act(hostId(), { type: 'kick', playerId: vika.id })
    expect(view().seats.map((s) => s.nick)).toEqual(['Аня', 'Бек'])
    expect(table.resume(vika.token)).toBeNull()
  })

  it('ход вне партии отклоняется', () => {
    expect(() => table.act(hostId(), { type: 'take' })).toThrow(IllegalMove)
  })

  it('после конца партии можно сыграть ещё раз', () => {
    table.join('Бек')
    table.act(hostId(), { type: 'start' })
    finishGame()
    expect(view().phase).toBe('FINISHED')
    expect(view().deckSize).toBe(0)
    table.act(hostId(), { type: 'start' })
    expect(view()).toMatchObject({ phase: 'PLAYING', deckSize: 24, loserId: null })
  })

  /** Отбивающийся бьёт, если может, иначе берёт; атакующий ходит первой картой и пасует */
  function finishGame() {
    const tryAct = (id: string, action: Parameters<Table['act']>[1]) => {
      try { table.act(id, action); return true } catch (e) { if (e instanceof IllegalMove) return false; throw e }
    }
    for (let i = 0; i < 5000 && view().phase === 'PLAYING'; i++) {
      const v = view()
      if (v.table.length === 0) {
        tryAct(v.attackerId!, { type: 'attack', card: table.viewFor(v.attackerId!).hand[0]! })
        continue
      }
      const open = v.table.find((p) => !p.defence)
      if (open && !v.taking) {
        const hand = table.viewFor(v.defenderId!).hand
        if (!hand.some((card) => tryAct(v.defenderId!, { type: 'beat', target: open.attack, card })))
          tryAct(v.defenderId!, { type: 'take' })
      } else tryAct(v.attackerId!, { type: 'pass' })
    }
  }
})

describe('создатель не в сети', () => {
  it('права у первого подключённого, после возвращения снова у создателя', () => {
    const creator = hostId()
    const [bek, vika] = [table.join('Бек'), table.join('Вика')]
    table.setConnected(creator, false)
    expect(table.viewFor(vika.id).hostId).toBe(bek.id)
    table.act(bek.id, { type: 'start' })
    table.setConnected(creator, true)
    expect(table.viewFor(vika.id).hostId).toBe(creator)
    expect(() => table.act(bek.id, { type: 'stop' })).toThrow(IllegalMove)
  })

  it('никого нет в сети: создатель остаётся создателем', () => {
    const creator = hostId()
    table.setConnected(creator, false)
    expect(table.host.id).toBe(creator)
  })
})

describe('что видит игрок', () => {
  it('нет чужих карт и токенов', () => {
    const bek = table.join('Бек')
    table.act(hostId(), { type: 'start' })
    const json = JSON.stringify(view())
    for (const card of table.viewFor(bek.id).hand)
      if (card !== view().trumpCard) expect(json).not.toContain(`"${card}"`)
    expect(json).not.toContain(bek.token)
    expect(json).not.toContain(table.host.token)
  })

  it('рука по мастям, козыри справа', () => {
    table.join('Бек')
    table.act(hostId(), { type: 'start' })
    const trump = suitOf(view().trumpCard!)
    const suits = view().hand.map(suitOf)
    expect(suits.slice(suits.findIndex((s) => s === trump)).every((s) => s === trump) || !suits.includes(trump)).toBe(true)
    expect(suits.filter((s, i) => s !== suits[i - 1])).toHaveLength(new Set(suits).size)
  })

  it('подкидывать могут только соседи отбивающегося', () => {
    for (const n of ['Б', 'В', 'Г']) table.join(n)
    table.act(hostId(), { type: 'start' })
    const v = view()
    const can = v.seats.filter((s) => s.canThrow).map((s) => s.id)
    expect(can).toHaveLength(2)
    expect(can).toContain(v.attackerId)
    expect(can).not.toContain(v.defenderId)
  })

  it('видно, кто не в сети', () => {
    const bek = table.join('Бек')
    table.setConnected(bek.id, false)
    expect(view().seats.map((s) => s.connected)).toEqual([true, false])
  })
})

describe('сохранение', () => {
  it('посреди кона восстанавливается то же самое, все не в сети', () => {
    const bek = table.join('Бек')
    table.act(hostId(), { type: 'start' })
    const attacker = view().attackerId!
    table.act(attacker, { type: 'attack', card: table.viewFor(attacker).hand[0]! })
    const restored = Table.restore(table.serialize())
    expect(restored.viewFor(hostId()).seats.map((s) => s.connected)).toEqual([false, false])
    for (const id of [hostId(), bek.id]) restored.setConnected(id, true)
    for (const id of [hostId(), bek.id]) expect(restored.viewFor(id)).toEqual(table.viewFor(id))
    expect(restored.resume(bek.token)?.id).toBe(bek.id)
  })
})

describe('протокол', () => {
  it.each([
    { type: 'join', nick: 'Бек' }, { type: 'join', token: 't' }, { type: 'attack', card: '6S' },
    { type: 'beat', target: '6S', card: '7S' }, { type: 'take' }, { type: 'pass' }, { type: 'start' },
    { type: 'stop' }, { type: 'kick', playerId: 'x' },
  ])('понимает %j', (msg) => {
    expect(parseClientMessage({ ...msg, extra: 1 })).toEqual(msg)
  })

  it.each([
    null, 'take', 5, [], {}, { type: 'hack' }, { type: 'attack', card: '5H' }, { type: 'attack' },
    { type: 'beat', target: '6S' }, { type: 'join', nick: 5 }, { type: 'join', token: {} }, { type: 'kick' },
  ].map((m) => [m]))('отбрасывает %j', (msg) => {
    expect(parseClientMessage(msg)).toBeNull()
  })

  it('код стола: 5 символов без похожих друг на друга, каждый раз новый', () => {
    expect(newTableId()).toMatch(/^[A-HJKMNP-Z2-9]{5}$/)
    expect(newTableId()).not.toBe(newTableId())
  })

  it.each([
    ['K7MX4', 'K7MX4'], [' k7m-x4 ', 'K7MX4'], ['К7МХ4', 'K7MX4'], ['авекр', 'ABEKP'],
    ['K7MX', null], ['K7MX45', null], ['K7MX0', null], ['', null], ['../..', null],
  ])('код «%s» понимается как %s', (raw, code) => {
    expect(normalizeCode(raw)).toBe(code)
  })
})
