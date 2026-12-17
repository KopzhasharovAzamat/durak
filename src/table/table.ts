import { rankValue, shuffledDeck, suitOf, type Card, type Suit } from '../game/cards'
import { applyMove, IllegalMove, newGame, throwers, type GameState } from '../game/game'
import { randomId, type Action, type TableView } from './protocol'

const MAX_PLAYERS = 6
const SUIT_ORDER: Suit[] = ['S', 'D', 'C', 'H']

export interface Player {
  id: string
  nick: string
  /** Секрет, по которому игрок возвращается на своё место */
  token: string
  connected: boolean
}

/** Стол целиком. Живёт только на сервере */
export class Table {
  readonly id: string
  private players: Player[]
  private game: GameState | null

  private constructor(id: string, players: Player[], game: GameState | null) {
    this.id = id
    this.players = players
    this.game = game
  }

  static create(id: string, hostNick: string): Table {
    const table = new Table(id, [], null)
    table.join(hostNick)
    return table
  }

  static restore(json: string): Table {
    const { id, players, game } = JSON.parse(json) as { id: string; players: Player[]; game: GameState | null }
    return new Table(id, players.map((p) => ({ ...p, connected: false })), game)
  }

  serialize(): string {
    return JSON.stringify({ id: this.id, players: this.players, game: this.game })
  }

  /** Управляет столом создатель, а пока он не в сети, первый подключённый игрок */
  get host(): Player {
    return this.players.find((p) => p.connected) ?? this.players[0]!
  }

  private get playing(): boolean {
    return this.game !== null && !this.game.over
  }

  join(rawNick: string): Player {
    const nick = rawNick.trim()
    if (nick.length < 1 || nick.length > 20) throw new IllegalMove('Ник должен быть от 1 до 20 символов')
    if (this.playing) throw new IllegalMove('Партия уже идёт. Дождись её конца')
    if (this.players.length >= MAX_PLAYERS) throw new IllegalMove(`За столом уже ${MAX_PLAYERS} игроков`)
    if (this.players.some((p) => p.nick.toLowerCase() === nick.toLowerCase()))
      throw new IllegalMove('Такой ник уже занят')
    const player: Player = { id: randomId(8), nick, token: randomId(32), connected: true }
    this.players.push(player)
    return player
  }

  resume(token: string): Player | null {
    return this.players.find((p) => p.token === token) ?? null
  }

  setConnected(playerId: string, connected: boolean) {
    const player = this.players.find((p) => p.id === playerId)
    if (player) player.connected = connected
  }

  act(playerId: string, action: Action) {
    switch (action.type) {
      case 'start':
        this.requireHost(playerId)
        if (this.playing) throw new IllegalMove('Партия уже идёт')
        if (this.players.length < 2) throw new IllegalMove('Нужно хотя бы 2 игрока')
        this.game = newGame(this.players.map((p) => p.id), shuffledDeck())
        break
      case 'stop':
        this.requireHost(playerId)
        if (!this.playing) throw new IllegalMove('Партия не идёт')
        this.game = null
        break
      case 'kick':
        this.requireHost(playerId)
        if (this.playing) throw new IllegalMove('Сначала заверши партию')
        if (action.playerId === this.host.id) throw new IllegalMove('Себя убрать нельзя')
        if (!this.players.some((p) => p.id === action.playerId)) throw new IllegalMove('Такого игрока нет')
        this.players = this.players.filter((p) => p.id !== action.playerId)
        break
      default:
        if (!this.game) throw new IllegalMove('Партия ещё не началась')
        this.game = applyMove(this.game, playerId, action)
    }
  }

  private requireHost(playerId: string) {
    if (playerId !== this.host.id) throw new IllegalMove('Это может только создатель стола')
  }

  viewFor(playerId: string): TableView {
    const { game } = this
    const canThrow = game && this.playing ? throwers(game) : []
    return {
      tableId: this.id,
      phase: !game ? 'LOBBY' : game.over ? 'FINISHED' : 'PLAYING',
      you: playerId,
      hostId: this.host.id,
      seats: this.players.map((p) => ({
        id: p.id,
        nick: p.nick,
        connected: p.connected,
        cardCount: game?.hands[p.id]?.length ?? 0,
        passed: game?.passed.includes(p.id) ?? false,
        out: game?.out.includes(p.id) ?? false,
        canThrow: canThrow.includes(p.id),
      })),
      hand: game ? sortHand(game.hands[playerId] ?? [], suitOf(game.trumpCard)) : [],
      table: game?.table.map((pair) => ({ ...pair })) ?? [],
      trumpCard: game?.trumpCard ?? null,
      deckSize: game?.deck.length ?? 0,
      attackerId: this.playing ? game!.attacker : null,
      defenderId: this.playing ? game!.defender : null,
      taking: game?.taking ?? false,
      lastBout: game?.lastBout ?? null,
      loserId: game?.loser ?? null,
    }
  }
}

function sortHand(hand: Card[], trump: Suit): Card[] {
  const weight = (card: Card) =>
    (suitOf(card) === trump ? SUIT_ORDER.length : SUIT_ORDER.indexOf(suitOf(card))) * 10 + rankValue(card)
  return [...hand].sort((a, b) => weight(a) - weight(b))
}
