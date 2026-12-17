<script setup lang="ts">
import { ref } from 'vue'
import { createTable } from '../net/server'
import { tokenKey } from '../net/tableSession'
import { savedNick, saveNick } from '../nick'
import { normalizeCode } from '../table/protocol'

const nick = ref(savedNick())
const rawCode = ref('')
const createError = ref('')
const codeError = ref('')
const creating = ref(false)

async function create() {
  if (creating.value) return
  creating.value = true
  createError.value = ''
  try {
    const { tableId, token } = await createTable(nick.value)
    localStorage.setItem(tokenKey(tableId), token)
    saveNick(nick.value)
    location.hash = `/t/${tableId}`
  } catch (e) {
    createError.value = (e as Error).message
  } finally {
    creating.value = false
  }
}

function enter() {
  const code = normalizeCode(rawCode.value)
  if (code) location.hash = `/t/${code}`
  else codeError.value = 'В коде 5 символов: буквы и цифры'
}
</script>

<template>
  <main class="panel">
    <h1>Дурак</h1>
    <p>Подкидной, 36 карт, от 2 до 6 игроков.</p>
    <form @submit.prevent="enter">
      <label for="code">Код стола от друга</label>
      <input
        id="code"
        v-model="rawCode"
        class="code-input"
        maxlength="12"
        autocomplete="off"
        autocapitalize="characters"
        spellcheck="false"
      />
      <p v-if="codeError" class="error" role="alert">{{ codeError }}</p>
      <button class="primary">Войти по коду</button>
    </form>
    <form class="divider" @submit.prevent="create">
      <label for="nick">Или создай свой стол. Твой ник</label>
      <input id="nick" v-model="nick" maxlength="20" autocomplete="off" />
      <p v-if="createError" class="error" role="alert">{{ createError }}</p>
      <button :disabled="creating">Создать стол</button>
    </form>
  </main>
</template>
