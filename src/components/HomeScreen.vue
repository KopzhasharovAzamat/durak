<script setup lang="ts">
import { ref } from 'vue'
import { createTable } from '../net/server'
import { tokenKey } from '../net/tableSession'
import { rememberForJoin, savedNick, saveNick } from '../nick'
import { normalizeCode } from '../table/protocol'
import JesterCap from './JesterCap.vue'
import PlayingCard from './PlayingCard.vue'
import RulesText from './RulesText.vue'
import SoundToggle from './SoundToggle.vue'

const FAN = ['6C', 'JD', 'QS', 'KH', 'AS']

const section = ref<'menu' | 'create' | 'join' | 'rules'>('menu')
const nick = ref(savedNick())
const rawCode = ref('')
const error = ref('')
const creating = ref(false)

function go(to: typeof section.value) {
  section.value = to
  error.value = ''
}

async function create() {
  if (creating.value) return
  creating.value = true
  error.value = ''
  try {
    const { tableId, token } = await createTable(nick.value)
    localStorage.setItem(tokenKey(tableId), token)
    saveNick(nick.value)
    location.hash = `/t/${tableId}`
  } catch (e) {
    error.value = (e as Error).message
  } finally {
    creating.value = false
  }
}

function enter() {
  const code = normalizeCode(rawCode.value)
  if (!code) error.value = 'В коде 5 символов: буквы и цифры'
  else if (!nick.value.trim()) error.value = 'Напиши ник, чтобы друзья тебя узнали'
  else {
    saveNick(nick.value)
    rememberForJoin(nick.value)
    location.hash = `/t/${code}`
  }
}
</script>

<template>
  <main class="home" :class="{ compact: section !== 'menu' }">
    <header class="hero">
      <div class="fan" aria-hidden="true">
        <span v-for="(card, i) in FAN" :key="card" :style="{ '--i': i - 2 }"><PlayingCard :card="card" /></span>
      </div>
      <h1><JesterCap />Дурак</h1>
    </header>

    <Transition name="swap" mode="out-in">
      <nav v-if="section === 'menu'" class="menu-list">
        <button class="primary" @click="go('create')">Создать стол</button>
        <button @click="go('join')">Войти по коду</button>
        <button @click="go('rules')">Правила</button>
        <SoundToggle />
      </nav>

      <form v-else-if="section === 'create'" class="sheet" @submit.prevent="create">
        <h2>Новый стол</h2>
        <label for="nick">Твой ник</label>
        <input id="nick" v-model="nick" maxlength="20" autocomplete="off" />
        <p v-if="error" class="error" role="alert">{{ error }}</p>
        <button class="primary" :disabled="creating">{{ creating ? 'Накрываем на стол…' : 'Создать стол' }}</button>
        <button type="button" class="plain" @click="go('menu')">Назад</button>
      </form>

      <form v-else-if="section === 'join'" class="sheet" @submit.prevent="enter">
        <h2>К друзьям за стол</h2>
        <label for="code">Код стола</label>
        <input
          id="code"
          v-model="rawCode"
          class="code-input"
          maxlength="12"
          autocomplete="off"
          autocapitalize="characters"
          spellcheck="false"
        />
        <label for="join-nick">Твой ник</label>
        <input id="join-nick" v-model="nick" maxlength="20" autocomplete="off" />
        <p v-if="error" class="error" role="alert">{{ error }}</p>
        <button class="primary">Войти</button>
        <button type="button" class="plain" @click="go('menu')">Назад</button>
      </form>

      <section v-else class="sheet">
        <h2>Правила</h2>
        <RulesText />
        <button @click="go('menu')">Понятно</button>
      </section>
    </Transition>
  </main>
</template>
