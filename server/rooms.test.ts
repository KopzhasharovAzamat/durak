// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { Rooms } from './rooms'

const HOUR = 3_600_000

describe('столы', () => {
  it('находит по коду в любом написании', () => {
    const rooms = new Rooms()
    const room = rooms.create('Аня')
    expect(rooms.find(` ${room.table.id.toLowerCase()} `)).toBe(room)
    expect(rooms.find('нет')).toBeNull()
  })

  it('не больше предела', () => {
    const rooms = new Rooms(2)
    rooms.create('Аня')
    rooms.create('Бек')
    expect(() => rooms.create('Вика')).toThrow('Сейчас слишком много столов')
  })

  it('удаляет стол, где 2 часа никого нет, и бережёт живой', () => {
    const rooms = new Rooms()
    const [empty, live] = [rooms.create('Аня'), rooms.create('Бек')]
    live.connect({ send() {}, close() {}, onMessage: (cb) => cb({ type: 'join', token: live.table.host.token }), onClose() {} })
    const now = Date.now()
    rooms.removeIdle(now + 2 * HOUR - 1_000)
    expect(rooms.find(empty.table.id)).toBe(empty)
    rooms.removeIdle(now + 2 * HOUR + 1_000)
    expect(rooms.find(empty.table.id)).toBeNull()
    expect(rooms.find(live.table.id)).toBe(live)
  })

  it('переживает сохранение и чтение, битый файл не мешает запуску', () => {
    const rooms = new Rooms()
    const { id, host } = rooms.create('Аня').table
    const again = new Rooms()
    again.load(rooms.dump())
    expect(again.find(id)!.table.host.token).toBe(host.token)
    expect(() => new Rooms().load('{битый')).not.toThrow()
  })
})
