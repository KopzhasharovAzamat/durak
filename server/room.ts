import { IllegalMove } from '../src/game/game'
import { SILENCE_LIMIT, type Channel } from '../src/net/channel'
import { parseClientMessage, type Action, type ServerMessage } from '../src/table/protocol'
import type { Table } from '../src/table/table'

interface Connection {
  channel: Channel
  playerId: string | null
  lastSeen: number
}

/** Время, за которое последнее сообщение успеет дойти до закрытия канала */
const CLOSE_DELAY = 1_000

/** Стол и подключённые к нему браузеры */
export class Room {
  readonly table: Table
  private connections = new Set<Connection>()
  /** С какого момента за столом никого нет. null: кто-то есть */
  private emptySince: number | null = Date.now()

  constructor(table: Table) {
    this.table = table
  }

  connect(channel: Channel) {
    const c: Connection = { channel, playerId: null, lastSeen: Date.now() }
    this.connections.add(c)
    channel.onClose(() => this.drop(c))
    channel.onMessage((msg) => this.receive(c, msg))
  }

  /** Отключает тех, кто молчит: телефон в фоне часто пропадает, не попрощавшись */
  sweep(now = Date.now()) {
    for (const c of this.connections) if (now - c.lastSeen > SILENCE_LIMIT) this.drop(c)
  }

  isIdle(now: number, limit: number): boolean {
    return this.emptySince !== null && now - this.emptySince > limit
  }

  private send = (c: Connection, msg: ServerMessage) => c.channel.send(msg)

  private reject(c: Connection, message: string) {
    this.send(c, { type: 'error', code: 'REJECTED', message })
  }

  private broadcast() {
    for (const c of this.connections)
      if (c.playerId) this.send(c, { type: 'state', view: this.table.viewFor(c.playerId) })
  }

  private drop(c: Connection) {
    if (!this.connections.delete(c)) return
    c.channel.close()
    if (!c.playerId) return
    this.table.setConnected(c.playerId, false)
    this.updateEmpty()
    this.broadcast()
  }

  /** Прощается с браузером, не трогая место игрока */
  private dismiss(c: Connection, code: 'REPLACED' | 'KICKED', message: string) {
    this.connections.delete(c)
    this.send(c, { type: 'error', code, message })
    setTimeout(() => c.channel.close(), CLOSE_DELAY)
  }

  private updateEmpty() {
    const someone = [...this.connections].some((c) => c.playerId)
    this.emptySince = someone ? null : (this.emptySince ?? Date.now())
  }

  private join(c: Connection, nick?: string, token?: string) {
    if (c.playerId) return this.reject(c, 'Ты уже за столом')
    let player = token === undefined ? null : this.table.resume(token)
    if (!player && nick === undefined)
      return this.send(c, { type: 'error', code: 'NEED_NICK', message: 'Представься' })
    player ??= this.table.join(nick!)
    for (const other of this.connections)
      if (other.playerId === player.id) this.dismiss(other, 'REPLACED', 'Стол открыт в другой вкладке')
    c.playerId = player.id
    this.table.setConnected(player.id, true)
    this.updateEmpty()
    this.send(c, { type: 'joined', playerId: player.id, token: player.token })
    this.broadcast()
  }

  private perform(playerId: string, action: Action) {
    this.table.act(playerId, action)
    if (action.type === 'kick')
      for (const c of this.connections)
        if (c.playerId === action.playerId) this.dismiss(c, 'KICKED', 'Тебя убрали из-за стола')
    this.broadcast()
  }

  private receive(c: Connection, raw: unknown) {
    if (!this.connections.has(c)) return
    c.lastSeen = Date.now()
    if ((raw as { type?: unknown } | null)?.type === 'ping') return c.channel.send({ type: 'pong' })
    const msg = parseClientMessage(raw)
    if (!msg) return this.reject(c, 'Непонятное сообщение')
    try {
      if (msg.type === 'join') this.join(c, msg.nick, msg.token)
      else if (c.playerId) this.perform(c.playerId, msg)
      else this.reject(c, 'Сначала сядь за стол')
    } catch (e) {
      if (!(e instanceof IllegalMove)) throw e
      this.reject(c, e.message)
    }
  }
}
