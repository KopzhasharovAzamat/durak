import { readdirSync, readFileSync } from 'node:fs'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { extname, join, relative, sep } from 'node:path'
import { WebSocketServer, type WebSocket } from 'ws'
import { IllegalMove } from '../src/game/game'
import type { Channel } from '../src/net/channel'
import type { Rooms } from './rooms'

const MAX_BYTES = 4_096
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
}

/** Читает сборку в память. Запрос может получить только файл из этого списка */
function loadFiles(dir: string): Map<string, { body: Buffer; type: string }> {
  const files = new Map<string, { body: Buffer; type: string }>()
  for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue
    const path = join(entry.parentPath, entry.name)
    const url = '/' + relative(dir, path).split(sep).join('/')
    files.set(url, { body: readFileSync(path), type: TYPES[extname(path)] ?? 'application/octet-stream' })
  }
  const index = files.get('/index.html')
  if (index) files.set('/', index)
  return files
}

async function readBody(req: IncomingMessage): Promise<string | null> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length
    if (size > MAX_BYTES) return null
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}

function json(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(JSON.stringify(body))
}

async function createTable(rooms: Rooms, req: IncomingMessage, res: ServerResponse) {
  const body = await readBody(req)
  if (body === null) return json(res, 413, { message: 'Слишком большой запрос' })
  let nick: unknown
  try {
    nick = (JSON.parse(body) as { nick?: unknown } | null)?.nick
  } catch {
    // Останется undefined
  }
  if (typeof nick !== 'string') return json(res, 400, { message: 'Непонятный запрос' })
  try {
    const { table } = rooms.create(nick)
    json(res, 201, { tableId: table.id, token: table.host.token })
  } catch (e) {
    if (!(e instanceof IllegalMove)) throw e
    json(res, 400, { message: e.message })
  }
}

function wrap(ws: WebSocket): Channel {
  return {
    send: (msg) => {
      if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg))
    },
    close: () => {
      ws.close()
      // Пропавший телефон на прощание не ответит
      setTimeout(() => ws.terminate(), 2_000).unref()
    },
    onMessage: (cb) =>
      ws.on('message', (data) => {
        let msg: unknown = null
        try {
          msg = JSON.parse(String(data))
        } catch {
          // null стол отклонит как непонятное сообщение
        }
        cb(msg)
      }),
    onClose: (cb) => ws.on('close', cb),
  }
}

export function createApp(rooms: Rooms, staticDir: string): Server {
  const files = loadFiles(staticDir)

  const server = createServer((req, res) => {
    const path = (req.url ?? '/').split('?')[0]!
    if (req.method === 'POST' && path === '/api/tables') {
      createTable(rooms, req, res).catch((e) => {
        console.error(e)
        if (!res.headersSent) json(res, 500, { message: 'Ошибка сервера' })
      })
      return
    }
    const file = req.method === 'GET' || req.method === 'HEAD' ? files.get(path) : undefined
    if (!file) return json(res, 404, { message: 'Не найдено' })
    res.writeHead(200, {
      'content-type': file.type,
      // Имена в /assets меняются с каждой сборкой, остальное нужно перепроверять
      'cache-control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
      'x-content-type-options': 'nosniff',
    })
    res.end(file.body)
  })

  const sockets = new WebSocketServer({ noServer: true, maxPayload: MAX_BYTES })
  server.on('upgrade', (req, socket, head) => {
    const code = req.url?.match(/^\/ws\/([A-Za-z0-9]{1,10})$/)?.[1]
    if (!code) return socket.destroy()
    sockets.handleUpgrade(req, socket, head, (ws) => {
      ws.on('error', () => ws.terminate())
      const room = rooms.find(code)
      if (room) return room.connect(wrap(ws))
      ws.send(JSON.stringify({ type: 'error', code: 'TABLE_NOT_FOUND', message: 'Такого стола нет' }))
      ws.close()
    })
  })
  return server
}
