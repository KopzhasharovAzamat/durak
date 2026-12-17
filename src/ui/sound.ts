import { ref } from 'vue'
import type { GameEvent } from './events'

/** Все звуки рождаются на месте, без файлов: нечему грузиться и опаздывать */
const KEY = 'durak:sound'
export const soundOn = ref(localStorage.getItem(KEY) !== 'off')

let ctx: AudioContext | null = null
let master: GainNode | null = null
let noise: AudioBuffer | null = null

/** Браузер разрешает звук только после касания, а iPhone усыпляет его в фоне */
export function unlockSound() {
  if (!soundOn.value || typeof AudioContext === 'undefined') return
  if (!ctx) {
    ctx = new AudioContext()
    master = ctx.createGain()
    master.gain.value = 0.5
    master.connect(ctx.destination)
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
    const data = noise.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  }
  if (ctx.state !== 'running') void ctx.resume().catch(() => {})
}

export function toggleSound() {
  soundOn.value = !soundOn.value
  localStorage.setItem(KEY, soundOn.value ? 'on' : 'off')
  if (soundOn.value) {
    unlockSound()
    slap()
  }
}

function envelope(at: number, peak: number, attack: number, length: number): GainNode {
  const gain = ctx!.createGain()
  gain.gain.setValueAtTime(0.0001, at)
  gain.gain.exponentialRampToValueAtTime(peak, at + attack)
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length)
  gain.connect(master!)
  return gain
}

function hiss(delay: number, freq: number, q: number, peak: number, length: number, slideTo = freq) {
  const at = ctx!.currentTime + delay
  const source = ctx!.createBufferSource()
  source.buffer = noise
  const filter = ctx!.createBiquadFilter()
  filter.type = 'bandpass'
  filter.Q.value = q
  filter.frequency.setValueAtTime(freq, at)
  filter.frequency.exponentialRampToValueAtTime(slideTo, at + length)
  source.connect(filter).connect(envelope(at, peak, 0.004, length))
  source.start(at, Math.random() * 0.5, length + 0.05)
}

function tone(delay: number, freq: number, length: number, peak: number, type: OscillatorType = 'sine', slideTo = freq) {
  const at = ctx!.currentTime + delay
  const osc = ctx!.createOscillator()
  osc.type = type
  osc.frequency.setValueAtTime(freq, at)
  osc.frequency.exponentialRampToValueAtTime(slideTo, at + length)
  osc.connect(envelope(at, peak, 0.012, length))
  osc.start(at)
  osc.stop(at + length + 0.05)
}

/** Карта легла на сукно */
function slap() {
  hiss(0, 1900, 0.8, 0.5, 0.07)
  tone(0, 150, 0.09, 0.4, 'sine', 70)
}
const swish = (delay: number) => hiss(delay, 900, 1.2, 0.22, 0.13, 3200)
/** Бубенцы на колпаке */
const jingle = (delay: number) =>
  [0, 0.07, 0.16, 0.22, 0.34].forEach((d, i) => tone(delay + d, [3100, 3700, 3300, 4100, 3500][i]!, 0.22, 0.07))

const PLAY: Record<GameEvent['type'], (e: GameEvent) => void> = {
  join: () => { tone(0, 520, 0.12, 0.2, 'triangle'); tone(0.09, 780, 0.18, 0.2, 'triangle') },
  deal: () => { for (let i = 0; i < 6; i++) swish(i * 0.08) },
  attack: slap,
  beat: (e) => {
    slap()
    if (e.type === 'beat' && e.trump) [660, 990, 1320].forEach((f, i) => tone(0.04 + i * 0.05, f, 0.25, 0.12, 'triangle'))
  },
  take: () => tone(0, 240, 0.3, 0.25, 'triangle', 150),
  pass: () => { tone(0, 190, 0.07, 0.35); tone(0.11, 170, 0.07, 0.35) },
  beaten: () => hiss(0, 500, 0.9, 0.35, 0.32, 2600),
  taken: () => [0, 0.07, 0.14].forEach(swish),
  'your-turn': () => { tone(0.25, 587, 0.2, 0.16, 'triangle'); tone(0.37, 880, 0.32, 0.16, 'triangle') },
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone(0.2 + i * 0.11, f, 0.35, 0.2, 'triangle')),
  lose: () => {
    ;[392, 370, 349].forEach((f, i) => tone(0.2 + i * 0.28, f, 0.26, 0.14, 'sawtooth', f * 0.97))
    tone(1.04, 330, 0.8, 0.14, 'sawtooth', 262)
    jingle(0.75)
  },
  draw: () => [440, 554, 440].forEach((f, i) => tone(0.2 + i * 0.16, f, 0.25, 0.16, 'triangle')),
  end: () => jingle(0.75),
}

export function playEvents(events: GameEvent[]) {
  if (events.some((e) => e.type === 'your-turn') && soundOn.value) navigator.vibrate?.(35)
  if (!soundOn.value || !ctx || ctx.state !== 'running') return
  for (const e of events) PLAY[e.type](e)
}
