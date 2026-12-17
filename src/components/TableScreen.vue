<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { connectToTable } from '../net/server'
import { tableSession } from '../net/tableSession'
import { savedNick, saveNick } from '../nick'
import GameScreen from './GameScreen.vue'
import LobbyScreen from './LobbyScreen.vue'

const props = defineProps<{ tableId: string }>()

const session = tableSession(props.tableId, () => connectToTable(props.tableId), localStorage)
const { view, status, error } = session

const nick = ref(savedNick())
function join() {
  saveNick(nick.value)
  session.join(nick.value)
}

// Экран телефона не должен гаснуть посреди партии: вместе с ним пропадёт связь
let lock: WakeLockSentinel | undefined
async function onVisible() {
  if (document.visibilityState !== 'visible') return
  session.wake()
  lock = await navigator.wakeLock?.request('screen').catch(() => undefined)
}
const reloadIfRestored = (e: PageTransitionEvent) => e.persisted && location.reload()

onMounted(() => {
  void onVisible()
  document.addEventListener('visibilitychange', onVisible)
  window.addEventListener('online', session.wake)
  window.addEventListener('pagehide', session.dispose)
  window.addEventListener('pageshow', reloadIfRestored)
})
onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', onVisible)
  window.removeEventListener('online', session.wake)
  window.removeEventListener('pagehide', session.dispose)
  window.removeEventListener('pageshow', reloadIfRestored)
  void lock?.release()
  session.dispose()
})
</script>

<template>
  <main v-if="status === 'need-nick'" class="panel">
    <h1>Стол {{ tableId }}</h1>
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
    <h1>Нет связи с сервером</h1>
    <p>Проверь интернет. Место за столом сохранится, а подключимся мы сами, как только связь появится.</p>
    <button class="primary" @click="session.retry()">Повторить</button>
  </main>

  <main v-else-if="status === 'not-found'" class="panel">
    <h1>Стола {{ tableId }} нет</h1>
    <p>Проверь код. Если за столом долго никого не было, он уже закрыт.</p>
    <a href="#/">На главную</a>
  </main>

  <template v-else-if="view">
    <p v-if="status !== 'online'" class="banner" role="status">Связь пропала, возвращаемся за стол…</p>
    <LobbyScreen v-if="view.phase === 'LOBBY'" :view="view" @act="session.act" />
    <GameScreen v-else :view="view" @act="session.act" />
  </template>

  <main v-else class="panel" role="status"><p>Подключаемся к столу…</p></main>

  <p v-if="error" class="toast" role="alert">{{ error }}</p>
</template>
