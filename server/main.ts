import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createApp } from './app'
import { Rooms } from './rooms'

const port = Number(process.env.PORT ?? 8090)
const host = process.env.HOST ?? '127.0.0.1'
const saveFile = process.env.SAVE_FILE ?? 'tables.json'

const rooms = new Rooms()
if (existsSync(saveFile)) {
  rooms.load(readFileSync(saveFile, 'utf8'))
  rmSync(saveFile)
}

const app = createApp(rooms, process.env.STATIC_DIR ?? 'dist')
setInterval(() => rooms.sweep(), 5_000)
setInterval(() => rooms.removeIdle(), 600_000)
app.listen(port, host, () => console.log(`Дурак: http://${host}:${port}`))

// Обновление сервера не должно обрывать партии
function shutdown() {
  // 600: в файле токены игроков
  writeFileSync(saveFile, rooms.dump(), { mode: 0o600 })
  process.exit(0)
}
process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)
