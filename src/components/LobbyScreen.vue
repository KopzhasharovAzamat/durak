<script setup lang="ts">
import { computed, ref } from 'vue'
import type { Action, TableView } from '../table/protocol'
import PlayerBadge from './PlayerBadge.vue'
import SoundToggle from './SoundToggle.vue'

const props = defineProps<{ view: TableView }>()
const emit = defineEmits<{ act: [action: Action] }>()

const PLACES = 6
const isHost = computed(() => props.view.you === props.view.hostId)
const hostNick = computed(() => props.view.seats.find((s) => s.id === props.view.hostId)?.nick)
const link = location.href
const copied = ref(false)

async function share() {
  try {
    if (navigator.share) await navigator.share({ title: 'Дурак', text: `Код стола: ${props.view.tableId}`, url: link })
    else {
      await navigator.clipboard.writeText(link)
      copied.value = true
    }
  } catch {
    // Передумали отправлять или буфер обмена запрещён: код всё равно на экране
  }
}
</script>

<template>
  <main class="lobby">
    <h1>Стол собирается</h1>
    <section class="invite">
      <p>Код стола</p>
      <p class="code" role="img" :aria-label="view.tableId">
        <span v-for="(char, i) in view.tableId" :key="i" aria-hidden="true" :style="{ '--i': i }">{{ char }}</span>
      </p>
      <button @click="share">{{ copied ? 'Ссылка скопирована' : 'Отправить ссылку' }}</button>
    </section>

    <h2>За столом: {{ view.seats.length }} из {{ PLACES }}</h2>
    <TransitionGroup tag="ul" name="sit" class="places">
      <li v-for="(s, i) in view.seats" :key="s.id">
        <PlayerBadge :nick="s.nick" :place="i" :offline="!s.connected" />
        <span class="nick">{{ s.nick }}</span>
        <span class="role">{{ !s.connected ? 'не в сети' : s.id === view.hostId ? 'создатель' : '' }}</span>
        <button
          v-if="isHost && s.id !== view.hostId"
          class="kick"
          :aria-label="`Убрать: ${s.nick}`"
          @click="emit('act', { type: 'kick', playerId: s.id })"
        >
          ✕
        </button>
      </li>
      <li v-for="n in PLACES - view.seats.length" :key="`free-${n}`" class="free" aria-hidden="true">
        <span class="badge"></span>
        <span class="nick">свободно</span>
      </li>
    </TransitionGroup>

    <button v-if="isHost" class="primary" :disabled="view.seats.length < 2" @click="emit('act', { type: 'start' })">
      Начать
    </button>
    <p v-else>Ждём, когда {{ hostNick }} начнёт игру</p>
    <div class="lobby-links">
      <SoundToggle />
      <a href="#/">Выйти в меню</a>
    </div>
  </main>
</template>
