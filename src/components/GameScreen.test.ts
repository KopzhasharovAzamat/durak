import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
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

it('второе нажатие подряд не играет соседнюю карту', async () => {
  vi.useFakeTimers()
  const w = screen({ you: 'а', hand: ['7S', '9S'] })
  await w.find('[data-card="7S"]').trigger('click')
  await w.setProps({ view: tableView({ you: 'а', hand: ['9S'], table: [{ attack: '7S', defence: null }] }) })
  vi.advanceTimersByTime(300)
  await w.find('[data-card="9S"]').trigger('click')
  expect(w.emitted('act')).toHaveLength(1)
  vi.advanceTimersByTime(200)
  await w.find('[data-card="9S"]').trigger('click')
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

it('карта из руки отправляет ход', async () => {
  const w = screen({ table: open })
  await w.find('[data-card="9S"]').trigger('click')
  expect(w.emitted('act')).toEqual([[{ type: 'beat', target: '8S', card: '9S' }]])
})

it('с двумя небитыми сначала выбирают, что бить', async () => {
  const w = screen({ table: [...open, { attack: '8C', defence: null }] })
  await w.find('[data-card="9S"]').trigger('click')
  expect(w.emitted('act')).toBeUndefined()
  expect(w.text()).toContain('Сначала выбери на столе')
  await w.find('[data-target="8S"]').trigger('click')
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
