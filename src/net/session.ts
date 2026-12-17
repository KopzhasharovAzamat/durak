import type { Ref } from 'vue'
import type { Action, TableView } from '../table/protocol'

export type Status =
  | 'connecting'
  | 'need-nick'
  | 'online'
  | 'reconnecting'
  | 'unreachable'
  | 'replaced'
  | 'kicked'

/** То, с чем работает интерфейс. У создателя и гостя одинаковое */
export interface Session {
  view: Ref<TableView | null>
  /** Текст последней ошибки, сам исчезает через несколько секунд */
  error: Ref<string | null>
  status: Ref<Status>
  join(nick: string): void
  act(action: Action): void
  retry(): void
  dispose(): void
}

export const hostKey = (tableId: string) => `durak:host:${tableId}`
export const guestKey = (tableId: string) => `durak:guest:${tableId}`
