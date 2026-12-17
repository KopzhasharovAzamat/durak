<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { Card } from '../game/cards'
import { cardClick } from '../moves'
import type { Action, TableView } from '../table/protocol'
import PlayingCard from './PlayingCard.vue'

const props = defineProps<{ view: TableView }>()
const emit = defineEmits<{ act: [action: Action] }>()

const CARDS_IN_ROW = 12
/** После хода рука сдвигается, и второе нажатие подряд пришлось бы на соседнюю карту */
const CLICK_PAUSE = 400
let lastMoveAt = 0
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
  (view) => {
    if (!view.table.some((pair) => pair.attack === target.value && !pair.defence)) target.value = null
    askTarget.value = false
  },
)
</script>

<template>
  <main class="game">
    <ul class="opponents">
      <li v-for="s in opponents" :key="s.id" :class="{ active: role(s.id), offline: !s.connected }">
        <span class="nick">{{ s.nick }}</span>
        <span class="count">{{ s.out ? 'без карт' : `карт: ${s.cardCount}` }}</span>
        <span class="role">{{ s.connected ? (s.passed ? 'пас' : role(s.id)) : 'не в сети' }}</span>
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
      <div v-if="view.trumpCard" class="deck">
        <PlayingCard :card="view.trumpCard" :class="{ gone: view.deckSize === 0 }" />
        <span>Козырь<br />{{ view.deckSize ? `В колоде: ${view.deckSize}` : 'Колода пуста' }}</span>
      </div>
      <div v-if="view.table.length === 0 && view.lastBout" class="last">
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
          :class="{ selected: pair.attack === target }"
          :data-target="pair.attack"
          @click="isDefender && !pair.defence && clickTarget(pair.attack)"
        >
          <PlayingCard :card="pair.attack" />
          <PlayingCard v-if="pair.defence" :card="pair.defence" class="defence" />
        </component>
      </div>
    </section>

    <section class="controls">
      <p class="headline" aria-live="polite">
        {{ askTarget ? 'Сначала выбери на столе, какую карту бить' : headline }}
      </p>
      <button v-if="canTake" class="primary" @click="emit('act', { type: 'take' })">Беру</button>
      <button v-if="canPass" class="primary" @click="emit('act', { type: 'pass' })">Пас</button>
      <template v-if="isHost">
        <button v-if="playing" class="quiet" @click="stopGame">Завершить партию</button>
        <button v-else class="primary" @click="emit('act', { type: 'start' })">Ещё раз</button>
      </template>
      <span v-else-if="!playing">Ждём, когда {{ nickOf(view.hostId) }} начнёт новую</span>
    </section>

    <section class="hand" aria-label="Твои карты">
      <div v-for="(row, i) in handRows" :key="i" class="row">
        <button v-for="card in row" :key="card" class="slot" :data-card="card" @click="clickCard(card)">
          <PlayingCard :card="card" />
        </button>
      </div>
    </section>
  </main>
</template>
