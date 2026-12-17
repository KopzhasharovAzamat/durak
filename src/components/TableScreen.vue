<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { guestSession } from '../net/guestSession'
import { hostSession } from '../net/hostSession'
import { connectToHost, listenAsHost } from '../net/peer'
import { hostKey } from '../net/session'
import { savedNick, saveNick } from '../nick'
import { Table } from '../table/table'
import GameScreen from './GameScreen.vue'
import LobbyScreen from './LobbyScreen.vue'

const props = defineProps<{ tableId: string }>()

const isHost = localStorage.getItem(hostKey(props.tableId)) !== null
const session = isHost
  ? hostSession(
      () => Table.restore(localStorage.getItem(hostKey(props.tableId))!),
      listenAsHost(props.tableId),
      localStorage,
    )
  : guestSession(props.tableId, connectToHost(props.tableId), localStorage)
const { view, status, error } = session

const nick = ref(savedNick())
function join() {
  saveNick(nick.value)
  session.join(nick.value)
}

// Экран телефона не должен гаснуть посреди партии: вместе с ним пропадёт связь
let lock: WakeLockSentinel | undefined
async function keepAwake() {
  if (document.visibilityState !== 'visible') return
  lock = await navigator.wakeLock?.request('screen').catch(() => undefined)
}
const reloadIfRestored = (e: PageTransitionEvent) => e.persisted && location.reload()

onMounted(() => {
  void keepAwake()
  document.addEventListener('visibilitychange', keepAwake)
  // Закрываем связь сразу, чтобы после обновления страницы имя стола было свободно
  window.addEventListener('pagehide', session.dispose)
  window.addEventListener('pageshow', reloadIfRestored)
})
onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', keepAwake)
  window.removeEventListener('pagehide', session.dispose)
  window.removeEventListener('pageshow', reloadIfRestored)
  void lock?.release()
  session.dispose()
})
const reload = () => location.reload()
</script>

<template>
  <main v-if="status === 'need-nick'" class="panel">
    <h1>Тебя зовут за стол</h1>
    <form @submit.prevent="join">
      <label for="nick">Твой ник</label>
      <input id="nick" v-model="nick" maxlength="20" autocomplete="off" autofocus />
      <button class="primary">Сесть за стол</button>
    </form>
  </main>

  <main v-else-if="status === 'kicked'" class="panel">
    <h1>Тебя убрали из-за стола</h1>
    <a href="#/">На главную</a>
  </main>

  <main v-else-if="status === 'replaced'" class="panel">
    <h1>Стол открыт в другой вкладке</h1>
    <button class="primary" @click="session.retry()">Играть здесь</button>
  </main>

  <main v-else-if="status === 'unreachable'" class="panel">
    <template v-if="isHost">
      <h1>Стол не открылся</h1>
      <p>Возможно, он уже открыт в другой вкладке. Если нет, проверь интернет.</p>
      <button class="primary" @click="reload">Повторить</button>
    </template>
    <template v-else>
      <h1>Не удалось подключиться к столу</h1>
      <p>Проверь, что создатель держит вкладку открытой, и попробуй другую сеть или отключи VPN.</p>
      <button class="primary" @click="session.retry()">Повторить</button>
    </template>
    <a href="#/">Создать новый стол</a>
  </main>

  <template v-else-if="view">
    <p v-if="status !== 'online'" class="banner" role="status">Связь пропала, возвращаемся за стол…</p>
    <LobbyScreen v-if="view.phase === 'LOBBY'" :view="view" @act="session.act" />
    <GameScreen v-else :view="view" @act="session.act" />
  </template>

  <main v-else class="panel" role="status"><p>Подключаемся к столу…</p></main>

  <p v-if="error" class="toast" role="alert">{{ error }}</p>
</template>
