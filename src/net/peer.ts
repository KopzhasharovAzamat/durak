import Peer, { type DataConnection } from 'peerjs'
import type { Channel } from './channel'
import type { Listen } from './hostSession'

const PREFIX = 'kzdurak-'
const RETRY_EVERY = 3_000
/** Столько ждём освобождения имени: после обновления страницы сервер помнит его ещё немного */
const CLAIM_LIMIT = 60_000

function wrap(conn: DataConnection, onClosed?: () => void): Channel {
  const closeListeners: (() => void)[] = []
  let closed = false
  const closedNow = () => {
    if (closed) return
    closed = true
    closeListeners.forEach((cb) => cb())
    onClosed?.()
  }
  conn.on('close', closedNow)
  conn.on('error', () => conn.close())
  return {
    send: (msg) => {
      if (conn.open) void conn.send(msg)
    },
    close: () => {
      conn.close()
      closedNow()
    },
    onMessage: (cb) => conn.on('data', cb),
    onClose: (cb) => closeListeners.push(cb),
  }
}

export const listenAsHost = (tableId: string): Listen => (onChannel, onState) => {
  const startedAt = Date.now()
  let peer: Peer
  let everOnline = false
  let stopped = false
  let timer: ReturnType<typeof setTimeout> | undefined

  function open() {
    peer = new Peer(PREFIX + tableId)
    peer.on('open', () => {
      everOnline = true
      onState('online')
    })
    peer.on('connection', (conn) => conn.on('open', () => onChannel(wrap(conn))))
    peer.on('disconnected', recover)
    peer.on('error', (e) => {
      if (!everOnline && Date.now() - startedAt > CLAIM_LIMIT) {
        onState(
          'unreachable',
          e.type === 'unavailable-id' ? 'Стол уже открыт в другой вкладке' : 'Не удалось открыть стол: нет связи',
        )
        stop()
        return
      }
      if (e.type !== 'peer-unavailable' && e.type !== 'webrtc') recover()
    })
  }

  /** Связь с сервером знакомств пропала. Уже подключённым гостям это не мешает */
  function recover() {
    if (stopped) return
    clearTimeout(timer)
    timer = setTimeout(() => {
      if (stopped) return
      if (peer.destroyed || !everOnline) {
        peer.destroy()
        open()
      } else if (peer.disconnected) peer.reconnect()
    }, RETRY_EVERY)
  }

  function stop() {
    stopped = true
    clearTimeout(timer)
    peer.destroy()
  }

  open()
  return stop
}

export const connectToHost = (tableId: string) => () =>
  new Promise<Channel>((resolve, reject) => {
    const peer = new Peer()
    const fail = (e: unknown) => {
      clearTimeout(timer)
      peer.destroy()
      reject(e)
    }
    const timer = setTimeout(() => fail(new Error('Создатель стола не отвечает')), 9_000)
    peer.on('error', fail)
    peer.on('open', () => {
      const conn = peer.connect(PREFIX + tableId, { reliable: true, serialization: 'json' })
      conn.on('error', fail)
      conn.on('open', () => {
        clearTimeout(timer)
        // После соединения ошибки сервера знакомств уже не важны
        peer.off('error', fail)
        peer.on('error', () => {})
        conn.off('error', fail)
        resolve(wrap(conn, () => peer.destroy()))
      })
    })
  })
