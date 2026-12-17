import { ref, shallowRef, type Ref } from 'vue'
import type { Action, ClientMessage, ServerMessage, TableView } from '../table/protocol'
import { PING_EVERY, SILENCE_LIMIT, type Channel } from './channel'
import { flashError } from './flash'

export type Status =
  | 'connecting'
  | 'need-nick'
  | 'online'
  | 'reconnecting'
  | 'unreachable'
  | 'replaced'
  | 'kicked'
  | 'not-found'

/** То, с чем работает интерфейс */
export interface Session {
  view: Ref<TableView | null>
  /** Текст последней ошибки, сам исчезает через несколько секунд */
  error: Ref<string | null>
  status: Ref<Status>
  join(nick: string): void
  act(action: Action): void
  retry(): void
  /** Страница снова на экране: проверить связь сейчас, не дожидаясь таймеров */
  wake(): void
  dispose(): void
}

export const tokenKey = (tableId: string) => `durak:token:${tableId}`

const FINAL = { KICKED: 'kicked', REPLACED: 'replaced', TABLE_NOT_FOUND: 'not-found' } as const

const RETRY_DELAYS = [1_000, 2_000, 4_000, 5_000]
/** Через сколько без связи честно сказать, что не получается */
const GIVE_UP_AFTER = 15_000
const ATTEMPT_TIMEOUT = 10_000
/** Сколько ждать ответа после возвращения из другого приложения */
const WAKE_TIMEOUT = 2_000

/** Место за столом: показывает присланное состояние и сам восстанавливает связь */
export function tableSession(
  tableId: string,
  connect: () => Promise<Channel>,
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>,
): Session {
  const key = tokenKey(tableId)
  const view = shallowRef<TableView | null>(null)
  const status = ref<Status>('need-nick')
  const { error, show, stop: stopFlash } = flashError()

  let channel: Channel | null = null
  let nick: string | undefined
  let lastSeen = 0
  let failures = 0
  /** Растёт с каждой попыткой, чтобы ответы прошлых попыток ничего не меняли */
  let attempt = 0
  let retryTimer: ReturnType<typeof setTimeout> | undefined
  let giveUpTimer: ReturnType<typeof setTimeout> | undefined
  let wakeTimer: ReturnType<typeof setTimeout> | undefined

  function begin(next: 'connecting' | 'reconnecting') {
    status.value = next
    failures = 0
    clearTimeout(giveUpTimer)
    giveUpTimer = setTimeout(() => (status.value = 'unreachable'), GIVE_UP_AFTER)
    void tryConnect()
  }

  async function tryConnect() {
    clearTimeout(retryTimer)
    const current = ++attempt
    const fail = () => {
      if (current !== attempt) return
      attempt++
      const delay = RETRY_DELAYS[Math.min(failures++, RETRY_DELAYS.length - 1)]
      retryTimer = setTimeout(tryConnect, delay)
    }
    const timeout = setTimeout(fail, ATTEMPT_TIMEOUT)
    try {
      const opened = await connect()
      clearTimeout(timeout)
      if (current !== attempt) return opened.close()
      channel = opened
      lastSeen = Date.now()
      opened.onMessage((msg) => channel === opened && receive(msg as ServerMessage))
      opened.onClose(() => channel === opened && lost())
      sendJoin()
    } catch {
      clearTimeout(timeout)
      fail()
    }
  }

  function sendJoin() {
    const msg: ClientMessage = { type: 'join' }
    const token = storage.getItem(key)
    if (token) msg.token = token
    if (nick !== undefined) msg.nick = nick
    channel!.send(msg)
  }

  /** Отключается и больше ничего не пробует */
  function hangUp() {
    attempt++
    clearTimeout(retryTimer)
    clearTimeout(giveUpTimer)
    clearTimeout(wakeTimer)
    const old = channel
    channel = null
    old?.close()
  }

  function lost() {
    const wasAskingNick = status.value === 'need-nick'
    hangUp()
    // Без ника возвращаться некуда: подключимся, когда его введут
    if (!wasAskingNick) begin(view.value ? 'reconnecting' : 'connecting')
  }

  function askNick() {
    clearTimeout(giveUpTimer)
    nick = undefined
    status.value = 'need-nick'
  }

  function receive(msg: ServerMessage | { type: 'pong' }) {
    lastSeen = Date.now()
    clearTimeout(wakeTimer)
    switch (msg.type) {
      case 'joined':
        storage.setItem(key, msg.token)
        // Дальше нас узнают по токену. С ником игрок, которого убрали, сел бы обратно сам
        nick = undefined
        break
      case 'state':
        clearTimeout(giveUpTimer)
        view.value = msg.view
        status.value = 'online'
        break
      case 'error':
        if (msg.code === 'REJECTED') {
          show(msg.message)
          if (status.value !== 'online') askNick()
        } else if (msg.code === 'NEED_NICK') {
          storage.removeItem(key)
          view.value = null
          askNick()
        } else {
          if (msg.code !== 'REPLACED') storage.removeItem(key)
          hangUp()
          status.value = FINAL[msg.code]
        }
        break
    }
  }

  function retry() {
    hangUp()
    if (storage.getItem(key) || nick !== undefined) begin(view.value ? 'reconnecting' : 'connecting')
    else status.value = 'need-nick'
  }

  const heartbeat = setInterval(() => {
    if (!channel) return
    if (Date.now() - lastSeen > SILENCE_LIMIT) lost()
    else channel.send({ type: 'ping' })
  }, PING_EVERY)

  if (storage.getItem(key)) begin('connecting')

  return {
    view,
    error,
    status,
    join(newNick) {
      nick = newNick
      if (channel) sendJoin()
      else begin('connecting')
    },
    act(action) {
      if (channel && status.value === 'online') channel.send(action)
      else show('Нет связи, подожди немного')
    },
    retry,
    wake() {
      if (channel) {
        channel.send({ type: 'ping' })
        clearTimeout(wakeTimer)
        wakeTimer = setTimeout(lost, WAKE_TIMEOUT)
      } else if (['connecting', 'reconnecting', 'unreachable'].includes(status.value)) retry()
    },
    dispose() {
      hangUp()
      clearInterval(heartbeat)
      stopFlash()
    },
  }
}
