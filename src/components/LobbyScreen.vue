<script setup lang="ts">
import { computed, ref } from 'vue'
import type { Action, TableView } from '../table/protocol'

const props = defineProps<{ view: TableView }>()
const emit = defineEmits<{ act: [action: Action] }>()

const isHost = computed(() => props.view.you === props.view.hostId)
const link = location.href
const copied = ref(false)
const input = ref<HTMLInputElement>()

async function copy() {
  try {
    await navigator.clipboard.writeText(link)
    copied.value = true
  } catch {
    // Буфер обмена запрещён: выделяем ссылку, чтобы её скопировали вручную
    input.value?.select()
  }
}
</script>

<template>
  <main class="panel">
    <h1>Стол собирается</h1>
    <label for="link">Ссылка для друзей</label>
    <div class="link">
      <input id="link" ref="input" :value="link" readonly @focus="input?.select()" />
      <button @click="copy">{{ copied ? 'Скопировано' : 'Скопировать' }}</button>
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
    <template v-if="isHost">
      <button class="primary" :disabled="view.seats.length < 2" @click="emit('act', { type: 'start' })">Начать</button>
      <p class="note">Не закрывай эту вкладку: игра идёт через неё</p>
    </template>
    <p v-else>Ждём, когда {{ view.seats[0]?.nick }} начнёт игру</p>
  </main>
</template>
