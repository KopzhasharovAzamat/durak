<script setup lang="ts">
import { computed, ref } from 'vue'
import type { Action, TableView } from '../table/protocol'

const props = defineProps<{ view: TableView }>()
const emit = defineEmits<{ act: [action: Action] }>()

const isHost = computed(() => props.view.you === props.view.hostId)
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
  <main class="panel">
    <h1>Стол собирается</h1>
    <div class="code">
      <p>Код стола</p>
      <strong>{{ view.tableId }}</strong>
      <button @click="share">{{ copied ? 'Ссылка скопирована' : 'Отправить ссылку' }}</button>
    </div>
    <h2>За столом: {{ view.seats.length }} из 6</h2>
    <ul class="players">
      <li v-for="s in view.seats" :key="s.id" :class="{ offline: !s.connected }">
        <span class="nick">{{ s.nick }}</span>
        <span v-if="s.id === view.hostId" class="role">создатель</span>
        <span v-if="!s.connected" class="role">не в сети</span>
        <button
          v-if="isHost && s.id !== view.hostId"
          class="kick"
          :aria-label="`Убрать: ${s.nick}`"
          @click="emit('act', { type: 'kick', playerId: s.id })"
        >
          ✕
        </button>
      </li>
    </ul>
    <button
      v-if="isHost"
      class="primary"
      :disabled="view.seats.length < 2"
      @click="emit('act', { type: 'start' })"
    >
      Начать
    </button>
    <p v-else>Ждём, когда {{ view.seats.find((s) => s.id === view.hostId)?.nick }} начнёт игру</p>
  </main>
</template>
