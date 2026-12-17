/** Двусторонняя связь с одним браузером. За ней может стоять PeerJS или пара объектов в тесте */
export interface Channel {
  send(msg: unknown): void
  close(): void
  onMessage(cb: (msg: unknown) => void): void
  onClose(cb: () => void): void
}

export const PING_EVERY = 5_000
/** Столько тишины считаем обрывом */
export const SILENCE_LIMIT = 15_000
