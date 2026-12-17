<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{ nick: string; place: number; offline?: boolean }>()
/** Цвет зависит от места, поэтому у всех за столом игрок одного цвета */
const COLORS = ['#9c3f78', '#b5532c', '#3b6fb0', '#5d7f2e', '#7350b8', '#1b7f8c']
const letter = computed(() => [...props.nick][0]?.toUpperCase() ?? '?')
</script>

<template>
  <span class="badge" :class="{ offline }" :style="{ '--color': COLORS[place % COLORS.length] }" aria-hidden="true">{{ letter }}</span>
</template>
