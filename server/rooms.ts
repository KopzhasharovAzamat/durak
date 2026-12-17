import { IllegalMove } from '../src/game/game'
import { newTableId, normalizeCode } from '../src/table/protocol'
import { Table } from '../src/table/table'
import { Room } from './room'

const IDLE_LIMIT = 2 * 3_600_000

/** Все столы сервера */
export class Rooms {
  private rooms = new Map<string, Room>()
  private readonly max: number

  constructor(max = 500) {
    this.max = max
  }

  create(hostNick: string): Room {
    if (this.rooms.size >= this.max) throw new IllegalMove('Сейчас слишком много столов, попробуй позже')
    let id = newTableId()
    while (this.rooms.has(id)) id = newTableId()
    const table = Table.create(id, hostNick)
    // Создатель подключится отдельно, по своему токену
    table.setConnected(table.host.id, false)
    const room = new Room(table)
    this.rooms.set(id, room)
    return room
  }

  find(rawCode: string): Room | null {
    const code = normalizeCode(rawCode)
    return code ? (this.rooms.get(code) ?? null) : null
  }

  sweep() {
    for (const room of this.rooms.values()) room.sweep()
  }

  removeIdle(now = Date.now()) {
    for (const [id, room] of this.rooms) if (room.isIdle(now, IDLE_LIMIT)) this.rooms.delete(id)
  }

  dump(): string {
    return JSON.stringify([...this.rooms.values()].map((room) => room.table.serialize()))
  }

  load(json: string) {
    try {
      for (const saved of JSON.parse(json) as string[]) {
        const table = Table.restore(saved)
        this.rooms.set(table.id, new Room(table))
      }
    } catch (e) {
      console.error('Не удалось прочитать сохранённые столы, начинаем без них', e)
    }
  }
}
