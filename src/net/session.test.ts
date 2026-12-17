import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Table } from '../table/table'
import type { ServerMessage } from '../table/protocol'
import type { Channel } from './channel'
import { guestSession } from './guestSession'
import { hostSession, type HostState } from './hostSession'
import { guestKey, hostKey, type Session } from './session'

class MemoryStorage implements Storage {
  private data = new Map<string, string>()
  get length() { return this.data.size }
  clear() { this.data.clear() }
  getItem(k: string) { return this.data.get(k) ?? null }
  key(i: number) { return [...this.data.keys()][i] ?? null }
  removeItem(k: string) { this.data.delete(k) }
  setItem(k: string, v: string) { this.data.set(k, v) }
}

/** Два связанных конца. cut() обрывает молча, как пропавший интернет */
function pair() {
  let alive = true
  let cut = false
  const end = () => ({ message: [] as ((m: unknown) => void)[], close: [] as (() => void)[] })
  const [x, y] = [end(), end()]
  const channel = (mine: typeof x, other: typeof x): Channel => ({
    send: (msg) => {
      const copy = JSON.parse(JSON.stringify(msg))
      queueMicrotask(() => { if (alive && !cut) other.message.forEach((cb) => cb(copy)) })
    },
    close: () => {
      if (!alive) return
      queueMicrotask(() => {
        alive = false
        for (const e of cut ? [mine] : [mine, other]) e.close.forEach((cb) => cb())
      })
    },
    onMessage: (cb) => mine.message.push(cb),
    onClose: (cb) => mine.close.push(cb),
  })
  return { a: channel(x, y), b: channel(y, x), cut: () => (cut = true) }
}

/** Сеть из одного стола */
class Net {
  accept: ((c: Channel) => void) | null = null
  state: ((s: HostState, m?: string) => void) | null = null
  attempts = 0
  links: ReturnType<typeof pair>[] = []
  listen = (onChannel: (c: Channel) => void, onState: (s: HostState, m?: string) => void) => {
    this.accept = onChannel
    this.state = onState
    onState('online')
    return () => {
      this.accept = null
      this.links.forEach((l) => l.b.close())
    }
  }
  connect = async () => {
    this.attempts++
    if (!this.accept) throw new Error('нет стола')
    const link = pair()
    this.links.push(link)
    this.accept(link.b)
    return link.a
  }
}

const flush = () => vi.advanceTimersByTimeAsync(0)
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms)

let net: Net
let hostStorage: Storage
let sessions: Session[]

beforeEach(() => {
  vi.useFakeTimers()
  net = new Net()
  hostStorage = new MemoryStorage()
  sessions = []
})
afterEach(() => {
  sessions.forEach((s) => s.dispose())
  vi.useRealTimers()
})

const keep = <T extends Session>(s: T) => (sessions.push(s), s)
const load = () => Table.restore(hostStorage.getItem(hostKey('abc'))!)
function openTable() {
  hostStorage.setItem(hostKey('abc'), Table.create('abc', 'Аня').serialize())
  return keep(hostSession(load, net.listen, hostStorage))
}
const openGuest = (storage: Storage = new MemoryStorage()) => keep(guestSession('abc', () => net.connect(), storage))
async function joined(nick: string, storage?: Storage) {
  const guest = openGuest(storage)
  guest.join(nick)
  await flush()
  return guest
}

describe('игра по сети', () => {
  it('гость входит, создатель стартует, у каждого своя рука', async () => {
    const host = openTable()
    const guest = openGuest()
    expect(guest.status.value).toBe('need-nick')
    guest.join('Бек')
    await flush()
    expect(guest.status.value).toBe('online')
    expect(host.view.value!.seats.map((s) => s.nick)).toEqual(['Аня', 'Бек'])
    host.act({ type: 'start' })
    await flush()
    expect(guest.view.value!.phase).toBe('PLAYING')
    expect(guest.view.value!.hand).toHaveLength(6)
    expect(host.view.value!.hand).toHaveLength(6)
    expect(guest.view.value!.hand).not.toEqual(host.view.value!.hand)
  })

  it('ход гостя видят все', async () => {
    const host = openTable()
    const guests = [await joined('Бек'), await joined('Вика')]
    host.act({ type: 'start' })
    await flush()
    const all = [host, ...guests]
    const attacker = all.find((s) => s.view.value!.you === s.view.value!.attackerId)!
    attacker.act({ type: 'attack', card: attacker.view.value!.hand[0]! })
    await flush()
    for (const s of all) expect(s.view.value!.table).toHaveLength(1)
  })

  it('недопустимый ход: ошибка только отправителю и ненадолго', async () => {
    const host = openTable()
    const [bek, vika] = [await joined('Бек'), await joined('Вика')]
    bek.act({ type: 'start' })
    await flush()
    expect(bek.error.value).toBe('Это может только создатель стола')
    expect([host.error.value, vika.error.value]).toEqual([null, null])
    expect(bek.status.value).toBe('online')
    await wait(4_000)
    expect(bek.error.value).toBeNull()
  })

  it('ошибку создателя видит только он', async () => {
    const host = openTable()
    host.act({ type: 'start' })
    expect(host.error.value).toBe('Нужно хотя бы 2 игрока')
  })

  it('мусор и действие до входа отклоняются, игра цела', async () => {
    const host = openTable()
    const raw = await net.connect()
    const got: ServerMessage[] = []
    raw.onMessage((m) => got.push(m as ServerMessage))
    for (const bad of [null, 'x', { type: 'hack' }, { type: 'attack', card: '5H' }, { type: 'start' }]) raw.send(bad)
    await flush()
    expect(got).toHaveLength(5)
    expect(got.every((m) => m.type === 'error' && m.code === 'REJECTED')).toBe(true)
    raw.send({ type: 'join', nick: 'Бек' })
    await flush()
    expect(host.view.value!.seats).toHaveLength(2)
  })

  it('занятый ник: ошибка и новая попытка', async () => {
    openTable()
    const guest = await joined('аня')
    expect([guest.status.value, guest.error.value]).toEqual(['need-nick', 'Такой ник уже занят'])
    guest.join('Бек')
    await flush()
    expect(guest.status.value).toBe('online')
  })

  it('убранный игрок узнаёт об этом и не возвращается сам', async () => {
    const host = openTable()
    const guest = await joined('Бек')
    host.act({ type: 'kick', playerId: guest.view.value!.you })
    await wait(30_000)
    expect(guest.status.value).toBe('kicked')
    expect(host.view.value!.seats).toHaveLength(1)
    expect(net.attempts).toBe(1)
  })
})

describe('возвращение', () => {
  it('гость обновил страницу: то же место и та же рука', async () => {
    const host = openTable()
    const storage = new MemoryStorage()
    const before = await joined('Бек', storage)
    host.act({ type: 'start' })
    await flush()
    const hand = before.view.value!.hand
    before.dispose()
    await flush()
    expect(host.view.value!.seats[1]!.connected).toBe(false)
    const after = openGuest(storage)
    await flush()
    expect(after.status.value).toBe('online')
    expect(after.view.value!.hand).toEqual(hand)
    expect(host.view.value!.seats[1]!.connected).toBe(true)
  })

  it('незнакомый токен: просим ник', async () => {
    openTable()
    const storage = new MemoryStorage()
    storage.setItem(guestKey('abc'), 'старый')
    const guest = openGuest(storage)
    await flush()
    expect(guest.status.value).toBe('need-nick')
    expect(storage.getItem(guestKey('abc'))).toBeNull()
  })

  it('вторая вкладка гостя вытесняет первую', async () => {
    const host = openTable()
    const storage = new MemoryStorage()
    const first = await joined('Бек', storage)
    const second = openGuest(storage)
    await wait(30_000)
    expect(first.status.value).toBe('replaced')
    expect(second.status.value).toBe('online')
    expect(host.view.value!.seats[1]!.connected).toBe(true)
    expect(net.attempts).toBe(2)
  })

  it('создатель обновил страницу посреди кона: всё на месте, гость вернулся сам', async () => {
    const host = openTable()
    const guest = await joined('Бек')
    host.act({ type: 'start' })
    await flush()
    const attacker = [host, guest].find((s) => s.view.value!.you === s.view.value!.attackerId)!
    attacker.act({ type: 'attack', card: attacker.view.value!.hand[0]! })
    await flush()
    const [hostBefore, guestBefore] = [host.view.value, guest.view.value]
    host.dispose()
    await flush()
    expect(guest.status.value).toBe('reconnecting')
    expect(guest.view.value).toEqual(guestBefore)
    const again = keep(hostSession(load, net.listen, hostStorage))
    await wait(1_000)
    expect(guest.status.value).toBe('online')
    expect(again.view.value).toEqual(hostBefore)
    expect(guest.view.value).toEqual(guestBefore)
  })

  it('вторая вкладка создателя не трогает партию, пока стол занят', () => {
    openTable()
    const loadTable = vi.fn(load)
    const second = keep(hostSession(loadTable, (_c, onState) => {
      onState('unreachable', 'Стол уже открыт в другой вкладке')
      return () => {}
    }, hostStorage))
    second.act({ type: 'start' })
    expect(loadTable).not.toHaveBeenCalled()
    expect([second.status.value, second.view.value, second.error.value])
      .toEqual(['unreachable', null, 'Стол уже открыт в другой вкладке'])
  })
})

it('убранный, пока был не в сети, сам за стол не садится', async () => {
  const host = openTable()
  const guest = await joined('Бек')
  const id = guest.view.value!.you
  host.dispose()
  await flush()
  const again = keep(hostSession(load, net.listen, hostStorage))
  again.act({ type: 'kick', playerId: id })
  await wait(5_000)
  expect(guest.status.value).toBe('need-nick')
  expect(again.view.value!.seats).toHaveLength(1)
})

describe('обрывы', () => {
  it('повторяет через 1, 2, 4, дальше 5 с и сдаётся на 15-й', async () => {
    const guest = openGuest()
    guest.join('Бек')
    await flush()
    const counts = [net.attempts]
    for (const ms of [1_000, 2_000, 4_000, 5_000]) {
      await wait(ms - 1)
      counts.push(net.attempts)
      await wait(1)
      counts.push(net.attempts)
    }
    expect(counts).toEqual([1, 1, 2, 2, 3, 3, 4, 4, 5])
    expect(guest.status.value).toBe('connecting')
    await wait(3_000)
    expect(guest.status.value).toBe('unreachable')
  })

  it('после unreachable сам подключается, когда создатель вернулся', async () => {
    const guest = openGuest()
    guest.join('Бек')
    await wait(20_000)
    expect(guest.status.value).toBe('unreachable')
    openTable()
    await wait(5_000)
    expect(guest.status.value).toBe('online')
  })

  it('retry пробует сразу', async () => {
    const guest = openGuest()
    guest.join('Бек')
    await wait(20_000)
    openTable()
    guest.retry()
    expect(guest.status.value).toBe('connecting')
    await flush()
    expect(guest.status.value).toBe('online')
  })

  it('зависшее подключение не мешает следующей попытке', async () => {
    let calls = 0
    const guest = keep(guestSession('abc', () => (++calls === 1 ? new Promise(() => {}) : net.connect()), new MemoryStorage()))
    openTable()
    guest.join('Бек')
    await wait(12_000)
    expect(guest.status.value).toBe('online')
  })

  it('тишина 15 с считается обрывом с обеих сторон', async () => {
    const host = openTable()
    const guest = await joined('Бек')
    await wait(60_000)
    expect(guest.status.value).toBe('online')
    expect(host.view.value!.seats[1]!.connected).toBe(true)
    net.links[0]!.cut()
    net.connect = async () => { throw new Error('нет сети') }
    await wait(21_000)
    expect(host.view.value!.seats[1]!.connected).toBe(false)
    expect(guest.status.value).toBe('reconnecting')
  })

  it('ход без связи: понятная ошибка', async () => {
    const host = openTable()
    const guest = await joined('Бек')
    host.dispose()
    await flush()
    guest.act({ type: 'take' })
    expect(guest.error.value).toBe('Нет связи, подожди немного')
  })
})
