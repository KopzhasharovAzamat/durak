// @vitest-environment node
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import WebSocket from 'ws'
import { createApp } from './app'
import { Rooms } from './rooms'

let dir: string
let rooms: Rooms
let app: ReturnType<typeof createApp>
let base: string
const clients: WebSocket[] = []

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'durak-'))
  writeFileSync(join(dir, 'index.html'), '<h1>Дурак</h1>')
  writeFileSync(join(dir, 'app.js'), '1')
  rooms = new Rooms()
  app = createApp(rooms, dir)
  await new Promise<void>((r) => app.listen(0, '127.0.0.1', r))
  base = `127.0.0.1:${(app.address() as AddressInfo).port}`
})
afterEach(async () => {
  clients.splice(0).forEach((ws) => ws.terminate())
  app.closeAllConnections()
  await new Promise((r) => app.close(r))
  rmSync(dir, { recursive: true })
})

const create = (body: string) =>
  fetch(`http://${base}/api/tables`, { method: 'POST', body, headers: { 'content-type': 'application/json' } })

/** Клиент, который складывает ответы и умеет дождаться нужного */
async function client(code: string) {
  const ws = new WebSocket(`ws://${base}/ws/${code}`)
  clients.push(ws)
  const got: any[] = []
  ws.on('message', (d) => got.push(JSON.parse(String(d))))
  await new Promise((r, e) => { ws.on('open', r); ws.on('error', e) })
  const until = async (ok: (m: any) => boolean) => {
    for (let i = 0; i < 200; i++) {
      const found = got.find(ok)
      if (found) return found
      await new Promise((r) => setTimeout(r, 10))
    }
    throw new Error('не дождались: ' + JSON.stringify(got))
  }
  return { ws, got, until, send: (m: unknown) => ws.send(typeof m === 'string' ? m : JSON.stringify(m)) }
}

describe('страницы', () => {
  it('отдаёт файлы сборки с правильным типом', async () => {
    const page = await fetch(`http://${base}/`)
    expect([page.status, page.headers.get('content-type')]).toEqual([200, 'text/html; charset=utf-8'])
    expect(await page.text()).toContain('Дурак')
    expect((await fetch(`http://${base}/app.js`)).headers.get('content-type')).toContain('javascript')
  })

  it.each(['/нет', '/%2e%2e/%2e%2e/package.json', '/..%2fpackage.json', '/%'])('%s: 404', async (path) => {
    expect((await fetch(`http://${base}${path}`)).status).toBe(404)
  })
})

describe('создание стола', () => {
  it('возвращает код и токен создателя', async () => {
    const res = await create('{"nick":"Аня"}')
    expect(res.status).toBe(201)
    const { tableId, token } = await res.json()
    expect(rooms.find(tableId)!.table.host).toMatchObject({ nick: 'Аня', token, connected: false })
  })

  it.each([['{"nick":""}', 'Ник должен быть от 1 до 20 символов'], ['{', 'Непонятный запрос'], ['null', 'Непонятный запрос'], ['{"nick":5}', 'Непонятный запрос']])(
    '%s: 400', async (body, message) => {
      const res = await create(body)
      expect([res.status, await res.json()]).toEqual([400, { message }])
    })

  it('слишком большой запрос отклоняется', async () => {
    const status = await create(JSON.stringify({ nick: 'x'.repeat(10_000) })).then((r) => r.status, () => 'оборвано')
    expect([413, 'оборвано']).toContain(status)
  })
})

describe('игра', () => {
  it('двое играют через настоящие сокеты', async () => {
    const { tableId, token } = await (await create('{"nick":"Аня"}')).json()
    const a = await client(tableId)
    a.send({ type: 'join', token })
    const b = await client(tableId.toLowerCase())
    b.send({ type: 'join', nick: 'Бек' })
    await a.until((m) => m.view?.seats.length === 2)
    a.send({ type: 'start' })
    const va = await a.until((m) => m.view?.phase === 'PLAYING')
    const vb = await b.until((m) => m.view?.phase === 'PLAYING')
    expect(va.view.hand).toHaveLength(6)
    expect(vb.view.hand).toHaveLength(6)
    expect(vb.view.hand).not.toEqual(va.view.hand)
    b.ws.close()
    await a.until((m) => m.view?.seats[1]?.connected === false)
  })

  it('нет такого стола: сообщение и закрытие', async () => {
    const c = await client('ZZZZZ')
    expect(await c.until(() => true)).toMatchObject({ type: 'error', code: 'TABLE_NOT_FOUND' })
  })

  it('битый JSON не роняет сервер и соединение', async () => {
    const { tableId } = await (await create('{"nick":"Аня"}')).json()
    const c = await client(tableId)
    c.send('{')
    await c.until((m) => m.code === 'REJECTED')
    c.send({ type: 'join', nick: 'Бек' })
    await c.until((m) => m.type === 'joined')
  })

  it('огромное сообщение рвёт только это соединение', async () => {
    const { tableId } = await (await create('{"nick":"Аня"}')).json()
    const bad = await client(tableId)
    const closed = new Promise((r) => bad.ws.on('close', r))
    bad.ws.on('error', () => {})
    bad.send('x'.repeat(100_000))
    await closed
    const ok = await client(tableId)
    ok.send({ type: 'join', nick: 'Бек' })
    await ok.until((m) => m.type === 'joined')
  })
})
