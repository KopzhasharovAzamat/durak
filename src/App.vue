<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import HomeScreen from './components/HomeScreen.vue'
import TableScreen from './components/TableScreen.vue'

const readTableId = () => location.hash.match(/^#\/t\/([a-z0-9]{10})$/)?.[1] ?? null
const tableId = ref(readTableId())
const update = () => (tableId.value = readTableId())
window.addEventListener('hashchange', update)
onBeforeUnmount(() => window.removeEventListener('hashchange', update))
</script>

<template>
  <TableScreen v-if="tableId" :key="tableId" :table-id="tableId" />
  <HomeScreen v-else />
</template>
