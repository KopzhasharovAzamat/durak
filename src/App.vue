<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import HomeScreen from './components/HomeScreen.vue'
import TableScreen from './components/TableScreen.vue'
import { normalizeCode } from './table/protocol'
import { unlockSound } from './ui/sound'

const readTableId = () => normalizeCode(location.hash.match(/^#\/t\/(\w+)$/)?.[1] ?? '')
const tableId = ref(readTableId())
const update = () => (tableId.value = readTableId())
window.addEventListener('hashchange', update)
// Каждое касание, а не только первое: после звонка или сворачивания звук засыпает
window.addEventListener('pointerup', unlockSound)
window.addEventListener('keydown', unlockSound)
onBeforeUnmount(() => {
  window.removeEventListener('hashchange', update)
  window.removeEventListener('pointerup', unlockSound)
  window.removeEventListener('keydown', unlockSound)
})
</script>

<template>
  <TableScreen v-if="tableId" :key="tableId" :table-id="tableId" />
  <HomeScreen v-else />
</template>
