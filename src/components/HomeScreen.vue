<script setup lang="ts">
import { ref } from 'vue'
import { IllegalMove } from '../game/game'
import { hostKey } from '../net/session'
import { newTableId } from '../table/protocol'
import { Table } from '../table/table'
import { savedNick, saveNick } from '../nick'

const nick = ref(savedNick())
const error = ref('')

function create() {
  try {
    const table = Table.create(newTableId(), nick.value)
    localStorage.setItem(hostKey(table.id), table.serialize())
    saveNick(nick.value)
    location.hash = `/t/${table.id}`
  } catch (e) {
    if (!(e instanceof IllegalMove)) throw e
    error.value = e.message
  }
}
</script>

<template>
  <main class="panel">
    <h1>Дурак</h1>
    <p>Подкидной, 36 карт, от 2 до 6 игроков. Создай стол и отправь друзьям ссылку.</p>
    <form @submit.prevent="create">
      <label for="nick">Твой ник</label>
      <input id="nick" v-model="nick" maxlength="20" autocomplete="off" autofocus />
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <button class="primary">Создать стол</button>
    </form>
  </main>
</template>
