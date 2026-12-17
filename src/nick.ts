const KEY = 'durak:nick'
export const savedNick = () => localStorage.getItem(KEY) ?? ''
export const saveNick = (nick: string) => localStorage.setItem(KEY, nick.trim())
