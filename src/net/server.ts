import type { Channel } from './channel'

/** Создаёт стол. Ошибка содержит текст для игрока */
export async function createTable(nick: string): Promise<{ tableId: string; token: string }> {
  let res: Response
  try {
    res = await fetch('api/tables', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ nick }),
    })
  } catch {
    throw new Error('Нет связи с сервером. Проверь интернет')
  }
  const body = (await res.json().catch(() => null)) as { tableId: string; token: string; message?: string } | null
  if (!res.ok || !body) throw new Error(body?.message ?? 'Сервер не отвечает, попробуй ещё раз')
  return body
}

export function connectToTable(tableId: string): Promise<Channel> {
  const url = new URL(`ws/${tableId}`, location.href)
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
  url.hash = ''
  const ws = new WebSocket(url)
  return new Promise((resolve, reject) => {
    ws.addEventListener('close', () => reject(new Error('Соединение закрыто')))
    ws.addEventListener('open', () =>
      resolve({
        send: (msg) => {
          if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg))
        },
        close: () => ws.close(),
        onMessage: (cb) => ws.addEventListener('message', (e) => cb(JSON.parse(String(e.data)))),
        onClose: (cb) => ws.addEventListener('close', () => cb()),
      }),
    )
  })
}
