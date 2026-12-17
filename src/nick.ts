const KEY = 'durak:nick'
export const savedNick = () => localStorage.getItem(KEY) ?? ''
export const saveNick = (nick: string) => localStorage.setItem(KEY, nick.trim())

/** Ник, с которым уже нажали «Войти» в меню: второй раз его спрашивать не нужно */
let pending = ''
export const rememberForJoin = (nick: string) => (pending = nick.trim())
export function takePendingNick(): string {
  const nick = pending
  pending = ''
  return nick
}
