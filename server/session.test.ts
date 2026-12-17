// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Channel } from '../src/net/channel'
import { tokenKey, tableSession, type Session } from '../src/net/tableSession'
import type { ServerMessage } from '../src/table/protocol'
import { Table } from '../src/table/table'
import { Room } from './room'

class MemoryStorage {
  private data = new Map<string, string>()
  getItem = (k: string) => this.data.get(k) ?? null
  removeItem = (k: string) => void this.data.delete(k)
  setItem = (k: string, v: string) => void this.data.set(k, v)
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

/** Сервер с одним столом. room = null: сервер недоступен */
class Net {
  room: Room | null = null
  attempts = 0
  links: ReturnType<typeof pair>[] = []
  connect = async () => {
    this.attempts++
    if (!this.room) throw new Error('нет связи')
    const link = pair()
    this.links.push(link)
    this.room.connect(link.b)
    return link.a
  }
  last = () => this.links[this.links.length - 1]!
}

const flush = () => vi.advanceTimersByTimeAsync(0)
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms)

let net: Net
let sessions: Session[]
let sweeper: ReturnType<typeof setInterval>

beforeEach(() => {
  vi.useFakeTimers()
  net = new Net()
  sessions = []
  sweeper = setInterval(() => net.room?.sweep(), 5_000)
})
afterEach(() => {
  clearInterval(sweeper)
  sessions.forEach((s) => s.dispose())
  vi.useRealTimers()
})

const open = (storage = new MemoryStorage()) => {
  const s = tableSession('ABCDE', () => net.connect(), storage)
  sessions.push(s)
  return s
}
const newRoom = () => {
  const table = Table.create('ABCDE', 'Аня')
  table.setConnected(table.host.id, false)
  return new Room(table)
}
/** Создатель уже получил токен при создании стола */
async function openTable() {
  net.room ??= newRoom()
  const storage = new MemoryStorage()
  storage.setItem(tokenKey('ABCDE'), net.room.table.host.token)
  const host = open(storage)
  await flush()
  return host
}
async function joined(nick: string, storage?: MemoryStorage) {
  const guest = open(storage)
  guest.join(nick)
  await flush()
  return guest
}

describe('игра по сети', () => {
  it('гость входит, создатель стартует, у каждого своя рука', async () => {
    const host = await openTable()
    const guest = open()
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
    const host = await openTable()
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
    const host = await openTable()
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
    const host = await openTable()
    host.act({ type: 'start' })
    await flush()
    expect(host.error.value).toBe('Нужно хотя бы 2 игрока')
  })

  it('мусор и действие до входа отклоняются, игра цела', async () => {
    const host = await openTable()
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
    await openTable()
    const guest = await joined('аня')
    expect([guest.status.value, guest.error.value]).toEqual(['need-nick', 'Такой ник уже занят'])
    guest.join('Бек')
    await flush()
    expect(guest.status.value).toBe('online')
  })

  it('убранный игрок узнаёт об этом и не возвращается сам', async () => {
    const host = await openTable()
    const guest = await joined('Бек')
    host.act({ type: 'kick', playerId: guest.view.value!.you })
    await wait(30_000)
    expect(guest.status.value).toBe('kicked')
    expect(host.view.value!.seats).toHaveLength(1)
    expect(net.attempts).toBe(2)
  })
})

describe('возвращение', () => {
  it('гость обновил страницу: то же место и та же рука', async () => {
    const host = await openTable()
    const storage = new MemoryStorage()
    const before = await joined('Бек', storage)
    host.act({ type: 'start' })
    await flush()
    const hand = before.view.value!.hand
    before.dispose()
    await flush()
    expect(host.view.value!.seats[1]!.connected).toBe(false)
    const after = open(storage)
    await flush()
    expect(after.status.value).toBe('online')
    expect(after.view.value!.hand).toEqual(hand)
    expect(host.view.value!.seats[1]!.connected).toBe(true)
  })

  it('незнакомый токен: просим ник', async () => {
    await openTable()
    const storage = new MemoryStorage()
    storage.setItem(tokenKey('ABCDE'), 'старый')
    const guest = open(storage)
    await flush()
    expect(guest.status.value).toBe('need-nick')
    expect(storage.getItem(tokenKey('ABCDE'))).toBeNull()
  })

  it('вторая вкладка гостя вытесняет первую', async () => {
    const host = await openTable()
    const storage = new MemoryStorage()
    const first = await joined('Бек', storage)
    const second = open(storage)
    await wait(30_000)
    expect(first.status.value).toBe('replaced')
    expect(second.status.value).toBe('online')
    expect(host.view.value!.seats[1]!.connected).toBe(true)
    expect(net.attempts).toBe(3)
  })

  it('создатель ушёл: остальные играют дальше', async () => {
    const host = await openTable()
    const [bek, vika] = [await joined('Бек'), await joined('Вика')]
    host.act({ type: 'start' })
    await flush()
    host.dispose()
    await flush()
    expect(bek.view.value!.hostId).toBe(bek.view.value!.you)
    expect([bek.status.value, vika.status.value, vika.view.value!.phase]).toEqual(['online', 'online', 'PLAYING'])
  })

  it('сервер перезапустился посреди партии: все вернулись к тем же картам', async () => {
    const host = await openTable()
    const guest = await joined('Бек')
    host.act({ type: 'start' })
    await flush()
    const before = [host.view.value!.hand, guest.view.value!.hand]
    const saved = net.room!.table.serialize()
    net.room = null
    net.links.forEach((l) => l.b.close())
    await flush()
    expect([host.status.value, guest.status.value]).toEqual(['reconnecting', 'reconnecting'])
    net.room = new Room(Table.restore(saved))
    await wait(2_000)
    expect([host.status.value, guest.status.value]).toEqual(['online', 'online'])
    expect([host.view.value!.hand, guest.view.value!.hand]).toEqual(before)
  })

  it('стола нет: так и говорим и больше не пробуем', async () => {
    const guest = open()
    net.connect = async () => {
      net.attempts++
      const link = pair()
      queueMicrotask(() => {
        link.b.send({ type: 'error', code: 'TABLE_NOT_FOUND', message: '' })
        link.b.close()
      })
      return link.a
    }
    guest.join('Бек')
    await wait(30_000)
    expect(guest.status.value).toBe('not-found')
    expect(net.attempts).toBe(1)
  })
})

it('убранный, пока был не в сети, сам за стол не садится', async () => {
  const host = await openTable()
  const guest = await joined('Бек')
  const connect = net.connect
  net.connect = async () => { throw new Error('нет сети') }
  net.last().b.close()
  await flush()
  host.act({ type: 'kick', playerId: guest.view.value!.you })
  net.connect = connect
  await wait(10_000)
  expect(guest.status.value).toBe('need-nick')
  expect(host.view.value!.seats).toHaveLength(1)
})

describe('обрывы', () => {
  it('повторяет через 1, 2, 4, дальше 5 с и сдаётся на 15-й', async () => {
    const guest = open()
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
    const guest = open()
    guest.join('Бек')
    await wait(20_000)
    expect(guest.status.value).toBe('unreachable')
    await openTable()
    await wait(5_000)
    expect(guest.status.value).toBe('online')
  })

  it('retry пробует сразу', async () => {
    const guest = open()
    guest.join('Бек')
    await wait(20_000)
    await openTable()
    guest.retry()
    expect(guest.status.value).toBe('connecting')
    await flush()
    expect(guest.status.value).toBe('online')
  })

  it('зависшее подключение не мешает следующей попытке', async () => {
    let calls = 0
    await openTable()
    const guest = tableSession('ABCDE', () => (++calls === 1 ? new Promise<Channel>(() => {}) : net.connect()), new MemoryStorage())
    sessions.push(guest)
    guest.join('Бек')
    await wait(12_000)
    expect(guest.status.value).toBe('online')
  })

  it('тишина 15 с считается обрывом с обеих сторон', async () => {
    const host = await openTable()
    const guest = await joined('Бек')
    await wait(60_000)
    expect(guest.status.value).toBe('online')
    expect(host.view.value!.seats[1]!.connected).toBe(true)
    net.last().cut()
    net.connect = async () => { throw new Error('нет сети') }
    await wait(21_000)
    expect(host.view.value!.seats[1]!.connected).toBe(false)
    expect(guest.status.value).toBe('reconnecting')
  })

  it('ход без связи: понятная ошибка', async () => {
    await openTable()
    const guest = await joined('Бек')
    net.room = null
    net.last().b.close()
    await flush()
    guest.act({ type: 'take' })
    expect(guest.error.value).toBe('Нет связи, подожди немного')
  })

  it('вернулся из другого приложения: ждать таймера не нужно', async () => {
    await openTable()
    const guest = await joined('Бек')
    net.last().cut()
    guest.wake()
    await wait(2_500)
    expect(guest.status.value).toBe('online')
    expect(net.links).toHaveLength(3)
  })

  it('вернулся, а связь жива: ничего не рвём', async () => {
    await openTable()
    const guest = await joined('Бек')
    guest.wake()
    await wait(10_000)
    expect(guest.status.value).toBe('online')
    expect(net.links).toHaveLength(2)
  })

  it('вернулся во время паузы между попытками: пробуем сразу', async () => {
    const guest = open()
    guest.join('Бек')
    await wait(20_000)
    net.room = newRoom()
    guest.wake()
    await flush()
    expect(guest.status.value).toBe('online')
  })
})
