<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { suitOf, type Card } from '../game/cards'
import { cardClick, isPlayable } from '../moves'
import type { Action, TableView } from '../table/protocol'
import { diffEvents, needsMe } from '../ui/events'
import { animateChange, snapshot } from '../ui/flights'
import CardBack from './CardBack.vue'
import ConfettiRain from './ConfettiRain.vue'
import JesterCap from './JesterCap.vue'
import PlayerBadge from './PlayerBadge.vue'
import PlayingCard from './PlayingCard.vue'
import RulesText from './RulesText.vue'
import SoundToggle from './SoundToggle.vue'
import SuitMark from './SuitMark.vue'

const props = defineProps<{ view: TableView }>()
const emit = defineEmits<{ act: [action: Action] }>()

const CARDS_IN_ROW = 12
/** После хода рука сдвигается, и второе нажатие подряд пришлось бы на соседнюю карту */
const CLICK_PAUSE = 400
let lastMoveAt = 0
const SPEECH_TIME = 1_800
const DECK_SIZE = 36

const root = ref<HTMLElement>()
/** Реплики над игроками: «Беру!», «Пас» */
const speech = reactive(new Map<string, string>())
const speechTimers = new Map<string, ReturnType<typeof setTimeout>>()
const celebrating = ref(false)
const target = ref<Card | null>(null)
const askTarget = ref(false)

const playing = computed(() => props.view.phase === 'PLAYING')
const isHost = computed(() => props.view.you === props.view.hostId)
const isDefender = computed(() => playing.value && props.view.you === props.view.defenderId)
const isAttacker = computed(() => playing.value && props.view.you === props.view.attackerId)
const me = computed(() => props.view.seats.find((s) => s.id === props.view.you))
const hasOpen = computed(() => props.view.table.some((pair) => !pair.defence))

const canTake = computed(() => isDefender.value && hasOpen.value && !props.view.taking)
const canPass = computed(
  () =>
    playing.value &&
    !!me.value?.canThrow &&
    !me.value.passed &&
    props.view.table.length > 0 &&
    (props.view.taking || !hasOpen.value),
)

const myTurn = computed(() => needsMe(props.view))
const trump = computed(() => props.view.trumpCard && suitOf(props.view.trumpCard))
const discardSize = computed(() => {
  const { seats, deckSize, table } = props.view
  const inHands = seats.reduce((sum, s) => sum + s.cardCount, 0)
  return Math.max(0, DECK_SIZE - inHands - deckSize - table.reduce((sum, p) => sum + (p.defence ? 2 : 1), 0))
})

/** Соперники по кругу, начиная со следующего за мной */
const opponents = computed(() => {
  const { seats, you } = props.view
  const i = seats.findIndex((s) => s.id === you)
  return [...seats.slice(i + 1), ...seats.slice(0, i)]
})

const handRows = computed(() => {
  const { hand } = props.view
  const count = Math.ceil(hand.length / CARDS_IN_ROW)
  const size = Math.ceil(hand.length / count)
  return Array.from({ length: count }, (_, i) => hand.slice(i * size, (i + 1) * size))
})

const placeOf = (id: string) => props.view.seats.findIndex((s) => s.id === id)
const nickOf = (id: string | null) => props.view.seats.find((s) => s.id === id)?.nick ?? 'игрок, который ушёл'

const headline = computed(() => {
  const { view } = props
  if (view.phase === 'FINISHED') {
    if (!view.loserId) return 'Ничья'
    return view.loserId === view.you ? 'Ты дурак' : `Дурак: ${nickOf(view.loserId)}`
  }
  if (me.value?.out) return 'У тебя больше нет карт. Смотри, кто останется'
  if (isDefender.value) {
    if (view.taking) return 'Ты берёшь карты'
    return view.table.length ? 'Ты отбиваешься' : `Ты отбиваешься, ходит ${nickOf(view.attackerId)}`
  }
  if (view.table.length === 0)
    return isAttacker.value ? `Твой ход. Отбивается ${nickOf(view.defenderId)}` : `Ходит ${nickOf(view.attackerId)}`
  const defender = nickOf(view.defenderId)
  const state = view.taking ? `${defender} берёт` : `Отбивается ${defender}`
  return me.value?.canThrow ? `${state}. Можно подкинуть` : state
})

function role(id: string): string {
  if (id === props.view.defenderId) return props.view.taking ? 'берёт' : 'отбивается'
  if (id === props.view.attackerId) return 'ходит'
  return ''
}

function say(seat: string, text: string) {
  speech.set(seat, text)
  clearTimeout(speechTimers.get(seat))
  speechTimers.set(seat, setTimeout(() => speech.delete(seat), SPEECH_TIME))
}

function clickCard(card: Card) {
  if (!playing.value || Date.now() - lastMoveAt < CLICK_PAUSE) return
  const action = cardClick(props.view, card, target.value)
  askTarget.value = !action && hasOpen.value
  if (!action) return
  lastMoveAt = Date.now()
  emit('act', action)
}

function stopGame() {
  if (window.confirm('Завершить партию для всех? Вернуть её будет нельзя.')) emit('act', { type: 'stop' })
}

function clickTarget(card: Card) {
  target.value = target.value === card ? null : card
  askTarget.value = false
}

watch(
  () => props.view,
  async (view, prev) => {
    if (!view.table.some((pair) => pair.attack === target.value && !pair.defence)) target.value = null
    askTarget.value = false
    for (const e of diffEvents(prev, view)) {
      if (e.type === 'take') say(e.seat, 'Беру!')
      else if (e.type === 'pass') say(e.seat, 'Пас')
      else if (e.type === 'win') celebrating.value = true
      else if (e.type === 'deal') celebrating.value = false
    }
    // Наблюдатель срабатывает до перерисовки: запоминаем, где карты лежали, и ведём их на новые места
    if (!root.value) return
    const before = snapshot(root.value)
    await nextTick()
    if (root.value) animateChange(root.value, before, prev, view)
  },
)

onMounted(() => {
  const { view } = props
  const freshDeal = view.table.length === 0 && !view.lastBout && view.seats.every((s) => s.cardCount === 6)
  if (freshDeal && root.value) animateChange(root.value, new Map(), null, view)
})
onBeforeUnmount(() => speechTimers.forEach((timer) => clearTimeout(timer)))
</script>

<template>
  <main ref="root" class="game" :class="{ 'my-turn': myTurn }">
    <header class="bar">
      <span class="table-code">Стол {{ view.tableId }}</span>
      <details class="menu">
        <summary>Меню</summary>
        <div>
          <SoundToggle />
          <button v-if="isHost && playing" class="plain" @click="stopGame">Завершить партию</button>
          <details class="rules-fold">
            <summary>Правила</summary>
            <RulesText />
          </details>
          <a href="#/">Выйти в меню</a>
        </div>
      </details>
    </header>

    <ul class="opponents">
      <li v-for="s in opponents" :key="s.id" :class="{ active: role(s.id), loser: !playing && s.id === view.loserId }">
        <span class="face" :data-fly="`seat:${s.id}`">
          <PlayerBadge :nick="s.nick" :place="placeOf(s.id)" :offline="!s.connected" />
          <JesterCap v-if="!playing && s.id === view.loserId" />
          <span class="count" role="img" :aria-label="s.out ? 'без карт' : `карт: ${s.cardCount}`">{{ s.cardCount }}</span>
        </span>
        <span class="nick">{{ s.nick }}</span>
        <span class="role">{{
          !s.connected ? 'не в сети' : s.out ? 'без карт' : s.passed ? 'пас' : role(s.id)
        }}</span>
        <Transition name="speech"><span v-if="speech.get(s.id)" class="speech">{{ speech.get(s.id) }}</span></Transition>
        <button
          v-if="isHost && !playing"
          class="kick"
          :aria-label="`Убрать: ${s.nick}`"
          @click="emit('act', { type: 'kick', playerId: s.id })"
        >
          ✕
        </button>
      </li>
    </ul>

    <section class="felt">
      <div v-if="view.trumpCard && trump" class="piles">
        <div class="deck" role="img" :aria-label="`Козырь ${view.trumpCard}, в колоде: ${view.deckSize}`">
          <PlayingCard v-if="view.deckSize > 0" :card="view.trumpCard" class="trump" />
          <SuitMark v-else :suit="trump" class="trump-mark" />
          <span data-fly="deck" class="stack"><CardBack v-if="view.deckSize > 1" /></span>
          <span v-if="view.deckSize > 0" class="pile-count">{{ view.deckSize }}</span>
        </div>
        <div class="discard" data-fly="discard" aria-hidden="true">
          <CardBack v-for="n in Math.min(4, Math.ceil(discardSize / 4))" :key="n" :style="{ '--n': n }" />
        </div>
      </div>

      <div v-if="!playing" class="result">
        <JesterCap v-if="view.loserId" />
        <h1>{{ headline }}</h1>
      </div>
      <div v-else-if="view.table.length === 0 && view.lastBout" class="last">
        <p>Прошлый кон</p>
        <div class="pairs">
          <div v-for="pair in view.lastBout" :key="pair.attack" class="pair">
            <PlayingCard :card="pair.attack" />
            <PlayingCard v-if="pair.defence" :card="pair.defence" class="defence" />
          </div>
        </div>
      </div>
      <div v-else class="pairs">
        <component
          :is="isDefender && !pair.defence && !view.taking ? 'button' : 'div'"
          v-for="pair in view.table"
          :key="pair.attack"
          class="pair"
          :class="{
            selected: pair.attack === target,
            trumped: pair.defence && suitOf(pair.defence) === trump && suitOf(pair.attack) !== trump,
          }"
          :data-target="pair.attack"
          @click="isDefender && !pair.defence && clickTarget(pair.attack)"
        >
          <PlayingCard :card="pair.attack" :data-fly="`card:${pair.attack}`" />
          <PlayingCard v-if="pair.defence" :card="pair.defence" class="defence" :data-fly="`card:${pair.defence}`" />
        </component>
      </div>
    </section>

    <section class="controls">
      <span class="me" :data-fly="`seat:${view.you}`">
        <PlayerBadge v-if="me" :nick="me.nick" :place="placeOf(me.id)" />
        <JesterCap v-if="!playing && view.loserId === view.you" />
        <Transition name="speech"
          ><span v-if="speech.get(view.you)" class="speech">{{ speech.get(view.you) }}</span></Transition
        >
      </span>
      <p v-if="playing" class="headline" aria-live="polite">
        {{ askTarget ? 'Сначала выбери на столе, какую карту бить' : headline }}
      </p>
      <p v-else class="headline">
        {{ isHost ? 'Сыграем ещё?' : `Ждём, когда ${nickOf(view.hostId)} начнёт новую` }}
      </p>
      <button v-if="canTake" class="primary" @click="emit('act', { type: 'take' })">Беру</button>
      <button v-if="canPass" class="primary" @click="emit('act', { type: 'pass' })">Пас</button>
      <button v-if="isHost && !playing" class="primary" @click="emit('act', { type: 'start' })">Ещё раз</button>
    </section>

    <section class="hand" aria-label="Твои карты">
      <div v-for="(row, i) in handRows" :key="i" class="row">
        <button
          v-for="card in row"
          :key="card"
          class="slot"
          :class="{ ready: isPlayable(view, card, target) }"
          :data-card="card"
          @click="clickCard(card)"
        >
          <PlayingCard :card="card" :data-fly="`card:${card}`" />
        </button>
      </div>
    </section>
    <ConfettiRain v-if="celebrating" @done="celebrating = false" />
  </main>
</template>
