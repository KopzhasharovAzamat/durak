import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { seat, tableView } from '../testView'
import type { TableView } from '../table/protocol'
import GameScreen from './GameScreen.vue'

const screen = (over: Partial<TableView> = {}) => mount(GameScreen, { props: { view: tableView(over) } })
const button = (w: ReturnType<typeof screen>, text: string) => w.findAll('button').find((b) => b.text() === text)
const open = [{ attack: '8S', defence: null }]
const beaten = [{ attack: '8S', defence: '9S' }]

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

it('завершить партию можно только с подтверждением', async () => {
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
  const w = screen({ you: 'а' })
  await button(w, 'Завершить партию')!.trigger('click')
  expect(w.emitted('act')).toBeUndefined()
  confirm.mockReturnValue(true)
  await button(w, 'Завершить партию')!.trigger('click')
  expect(w.emitted('act')).toEqual([[{ type: 'stop' }]])
})

it('второе нажатие клавиши подряд не играет соседнюю карту', async () => {
  vi.useFakeTimers()
  const w = screen({ you: 'а', hand: ['7S', '7C'] })
  await w.find('[data-card="7S"]').trigger('click')
  await w.setProps({ view: tableView({ you: 'а', hand: ['7C'], table: [{ attack: '7S', defence: null }] }) })
  vi.advanceTimersByTime(300)
  await w.find('[data-card="7C"]').trigger('click')
  expect(w.emitted('act')).toHaveLength(1)
  vi.advanceTimersByTime(200)
  await w.find('[data-card="7C"]').trigger('click')
  expect(w.emitted('act')).toHaveLength(2)
})

it('при пустом столе показан прошлый кон', () => {
  const lastBout = [{ attack: '8S', defence: 'KS' }]
  expect(screen({ lastBout }).find('.last').findAll('.card')).toHaveLength(2)
  expect(screen({ lastBout, table: open }).find('.last').exists()).toBe(false)
  expect(screen().find('.last').exists()).toBe(false)
})

describe('кнопки', () => {
  it('«Беру» только отбивающемуся при небитой карте и до «беру»', async () => {
    const w = screen({ table: open })
    await button(w, 'Беру')!.trigger('click')
    expect(w.emitted('act')).toEqual([[{ type: 'take' }]])
    expect(button(screen({ table: beaten }), 'Беру')).toBeUndefined()
    expect(button(screen({ table: open, taking: true }), 'Беру')).toBeUndefined()
    expect(button(screen({ table: open, you: 'а' }), 'Беру')).toBeUndefined()
    expect(button(screen(), 'Беру')).toBeUndefined()
  })

  it('«Пас» только соседям, когда всё бито или берут', async () => {
    const w = screen({ you: 'а', table: beaten })
    await button(w, 'Пас')!.trigger('click')
    expect(w.emitted('act')).toEqual([[{ type: 'pass' }]])
    expect(button(screen({ you: 'а', table: open, taking: true }), 'Пас')).toBeDefined()
    expect(button(screen({ you: 'а', table: open }), 'Пас')).toBeUndefined()
    expect(button(screen({ you: 'а' }), 'Пас')).toBeUndefined()
    expect(button(screen({ table: beaten }), 'Пас')).toBeUndefined()
    const stranger = [seat('а', { canThrow: true }), seat('я'), seat('в', { canThrow: true }), seat('г')]
    expect(button(screen({ you: 'г', seats: stranger, table: beaten }), 'Пас')).toBeUndefined()
    const passed = [seat('а', { canThrow: true, passed: true }), seat('я')]
    expect(button(screen({ you: 'а', seats: passed, table: beaten }), 'Пас')).toBeUndefined()
  })

  it('управление партией только у создателя', () => {
    expect(button(screen({ you: 'а' }), 'Завершить партию')).toBeDefined()
    expect(button(screen(), 'Завершить партию')).toBeUndefined()
  })
})

it('ник с разметкой показан текстом', () => {
  const w = screen({ seats: [seat('а', { nick: '<mark>x</mark>' }), seat('я')] })
  expect(w.text()).toContain('<mark>x</mark>')
  expect(w.find('mark').exists()).toBe(false)
})

describe('перетаскивание', () => {
  // Стол сверху, под ним рука. Пары лежат на столе слева направо, карта 60×90
  const PAIR_X: Record<string, number> = { '8S': 100, '8C': 200 }
  beforeEach(() => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const target = (this as HTMLElement).dataset?.target
      if (this.classList.contains('felt')) return new DOMRect(0, 0, 400, 300)
      if (target) return new DOMRect(PAIR_X[target], 100, 60, 90)
      if (this.closest('.slot')) return new DOMRect(100, 400, 60, 90)
      return new DOMRect(0, 0, 0, 0)
    })
  })
  const twoOpen = [...open, { attack: '8C', defence: null }]
  const at = (clientX: number, clientY: number) => ({ pointerId: 1, pointerType: 'mouse', button: 0, clientX, clientY, detail: 1 })

  async function fire(slot: { element: Element }, type: string, init: PointerEventInit) {
    slot.element.dispatchEvent(new PointerEvent(type, { bubbles: true, ...init }))
    await nextTick()
  }

  async function drag(w: ReturnType<typeof screen>, card: string, x: number, y: number, end = 'pointerup') {
    const slot = w.find(`[data-card="${card}"]`)
    await fire(slot, 'pointerdown', at(130, 445))
    await fire(slot, 'pointermove', at(130, 400))
    await fire(slot, 'pointermove', at(x, y))
    await fire(slot, end, at(x, y))
    if (end === 'pointerup') await fire(slot, 'click', at(x, y))
  }

  it('карта на столе: ход', async () => {
    const w = screen({ you: 'а' })
    await drag(w, '9S', 300, 250)
    expect(w.emitted('act')).toEqual([[{ type: 'attack', card: '9S' }]])
  })

  it('отбивает ту карту, поверх которой отпустили', async () => {
    const w = screen({ table: twoOpen, hand: ['AH'] })
    await drag(w, 'AH', 235, 150)
    expect(w.emitted('act')).toEqual([[{ type: 'beat', target: '8C', card: 'AH' }]])
  })

  it('между двумя подходящими хода нет, есть подсказка', async () => {
    const w = screen({ table: twoOpen, hand: ['AH'] })
    await drag(w, 'AH', 330, 250)
    expect(w.emitted('act')).toBeUndefined()
    expect(w.text()).toContain('Положи карту на ту')
  })

  it('не донёс до стола, отменил или просто нажал: хода нет', async () => {
    const w = screen({ you: 'а' })
    await drag(w, '9S', 130, 380)
    await drag(w, '9S', 300, 150, 'pointercancel')
    expect(w.emitted('act')).toBeUndefined()
    expect(w.find('.dragging').exists()).toBe(false)
    const slot = w.find('[data-card="9S"]')
    await fire(slot, 'pointerdown', at(130, 445))
    await fire(slot, 'pointerup', at(131, 446))
    await fire(slot, 'click', at(131, 446))
    expect(w.emitted('act')).toBeUndefined()
    expect(w.text()).toContain('Перетащи карту')
  })

  it('второй палец не мешает первому', async () => {
    const w = screen({ you: 'а' })
    const slot = w.find('[data-card="9S"]')
    await fire(slot, 'pointerdown', at(130, 445))
    await fire(w.find('[data-card="7S"]'), 'pointerdown', { ...at(130, 445), pointerId: 2 })
    await fire(slot, 'pointermove', at(200, 150))
    await fire(slot, 'pointerup', at(200, 150))
    expect(w.emitted('act')).toEqual([[{ type: 'attack', card: '9S' }]])
  })

  it('брошенная карта ждёт ответа на столе, а без ответа возвращается', async () => {
    vi.useFakeTimers()
    const w = screen({ you: 'а' })
    await drag(w, '9S', 300, 150)
    expect(w.find('.dragging').attributes('data-card')).toBe('9S')
    await drag(w, '7S', 300, 150)
    expect(w.emitted('act')).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(2_000)
    expect(w.find('.dragging').exists()).toBe(false)
  })

  it('если карты забрали из руки посреди движения, ничего не происходит', async () => {
    const w = screen({ you: 'а' })
    const slot = w.find('[data-card="9S"]')
    await fire(slot, 'pointerdown', at(130, 445))
    await fire(slot, 'pointermove', at(200, 150))
    await w.setProps({ view: tableView({ you: 'а', hand: ['7S'] }) })
    await drag(w, '7S', 300, 150)
    expect(w.emitted('act')).toEqual([[{ type: 'attack', card: '7S' }]])
  })
})

it('с клавиатуры карта играет сама', async () => {
  const w = screen({ table: open })
  await w.find('[data-card="9S"]').trigger('click')
  expect(w.emitted('act')).toEqual([[{ type: 'beat', target: '8S', card: '9S' }]])
})

it('в конце видно, кто дурак', () => {
  const over = { phase: 'FINISHED' as const, attackerId: null, defenderId: null, hand: [] }
  expect(screen({ ...over, loserId: 'в' }).text()).toContain('Дурак: в')
  expect(screen({ ...over, loserId: 'я' }).text()).toContain('Ты дурак')
  expect(screen(over).text()).toContain('Ничья')
  expect(button(screen({ ...over, you: 'а' }), 'Ещё раз')).toBeDefined()
  expect(button(screen(over), 'Ещё раз')).toBeUndefined()
})
