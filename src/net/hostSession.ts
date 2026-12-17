import { ref, shallowRef } from 'vue'
import { IllegalMove } from '../game/game'
import { parseClientMessage, type Action, type ServerMessage, type TableView } from '../table/protocol'
import type { Table } from '../table/table'
import { PING_EVERY, SILENCE_LIMIT, type Channel } from './channel'
import { flashError } from './flash'
import { hostKey, type Session, type Status } from './session'

export type HostState = 'connecting' | 'online' | 'unreachable'

/** Открывает стол для гостей. Возвращает функцию, которая его закрывает */
export type Listen = (
  onChannel: (channel: Channel) => void,
  onState: (state: HostState, message?: string) => void,
) => () => void

interface Connection {
  channel: Channel
  playerId: string | null
  lastSeen: number
}

/** Время, за которое последнее сообщение успеет дойти до закрытия канала */
const CLOSE_DELAY = 1_000

/**
 * Браузер создателя: здесь живёт стол, сюда приходят ходы гостей.
 * Стол читается только после 'online': пока он занят другой вкладкой, сохранение может быть устаревшим.
 */
export function hostSession(loadTable: () => Table, listen: Listen, storage: Storage): Session {
  const view = shallowRef<TableView | null>(null)
  const status = ref<Status>('connecting')
  const { error, show, stop: stopFlash } = flashError()
  const connections = new Set<Connection>()
  let table: Table | null = null
  let disposed = false

  function broadcast() {
    if (!table) return
    storage.setItem(hostKey(table.id), table.serialize())
    view.value = table.viewFor(table.host.id)
    for (const c of connections)
      if (c.playerId) send(c, { type: 'state', view: table.viewFor(c.playerId) })
  }

  const send = (c: Connection, msg: ServerMessage) => c.channel.send(msg)
  const reject = (c: Connection, message: string) => send(c, { type: 'error', code: 'REJECTED', message })

  function drop(c: Connection) {
    if (!connections.delete(c) || disposed) return
    c.channel.close()
    if (c.playerId && table) {
      table.setConnected(c.playerId, false)
      broadcast()
    }
  }

  /** Прощается с браузером, не трогая место игрока */
  function dismiss(c: Connection, code: 'REPLACED' | 'KICKED', message: string) {
    connections.delete(c)
    send(c, { type: 'error', code, message })
    setTimeout(() => c.channel.close(), CLOSE_DELAY)
  }

  function join(c: Connection, nick?: string, token?: string) {
    if (!table) return
    if (c.playerId) return reject(c, 'Ты уже за столом')
    let player = token === undefined ? null : table.resume(token)
    // Место создателя принадлежит этой вкладке
    if (player === table.host) player = null
    if (!player && nick === undefined) return send(c, { type: 'error', code: 'NEED_NICK', message: 'Представься' })
    player ??= table.join(nick!)
    for (const other of connections)
      if (other.playerId === player.id) dismiss(other, 'REPLACED', 'Стол открыт в другой вкладке')
    c.playerId = player.id
    table.setConnected(player.id, true)
    send(c, { type: 'joined', playerId: player.id, token: player.token })
    broadcast()
  }

  function perform(playerId: string, action: Action) {
    table!.act(playerId, action)
    if (action.type === 'kick')
      for (const c of connections)
        if (c.playerId === action.playerId) dismiss(c, 'KICKED', 'Тебя убрали из-за стола')
    broadcast()
  }

  function receive(c: Connection, raw: unknown) {
    if (!connections.has(c)) return
    c.lastSeen = Date.now()
    if ((raw as { type?: unknown } | null)?.type === 'ping') return c.channel.send({ type: 'pong' })
    const msg = parseClientMessage(raw)
    if (!msg) return reject(c, 'Непонятное сообщение')
    try {
      if (msg.type === 'join') join(c, msg.nick, msg.token)
      else if (c.playerId) perform(c.playerId, msg)
      else reject(c, 'Сначала сядь за стол')
    } catch (e) {
      if (!(e instanceof IllegalMove)) throw e
      reject(c, e.message)
    }
  }

  const stopListening = listen(
    (channel) => {
      const c: Connection = { channel, playerId: null, lastSeen: Date.now() }
      connections.add(c)
      channel.onMessage((msg) => receive(c, msg))
      channel.onClose(() => drop(c))
    },
    (state, message) => {
      if (disposed) return
      if (state === 'online' && !table) {
        table = loadTable()
        broadcast()
      }
      status.value = state
      if (message) show(message)
    },
  )

  const watchdog = setInterval(() => {
    for (const c of connections) if (Date.now() - c.lastSeen > SILENCE_LIMIT) drop(c)
  }, PING_EVERY)

  return {
    view,
    error,
    status,
    join: () => {},
    act(action) {
      if (!table) return
      try {
        perform(table.host.id, action)
      } catch (e) {
        if (!(e instanceof IllegalMove)) throw e
        show(e.message)
      }
    },
    retry: () => {},
    dispose() {
      disposed = true
      clearInterval(watchdog)
      stopFlash()
      stopListening()
    },
  }
}
