<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue'
import type { Suit } from '../game/cards'
import SuitMark from './SuitMark.vue'

const emit = defineEmits<{ done: [] }>()
const SUITS: Suit[] = ['S', 'H', 'C', 'D']
const pieces = Array.from({ length: 36 }, (_, i) => ({
  suit: SUITS[i % 4]!,
  style: {
    left: `${Math.random() * 100}%`,
    '--size': `${12 + Math.random() * 18}px`,
    '--drift': `${Math.random() * 120 - 60}px`,
    '--turn': `${Math.random() * 720 - 360}deg`,
    animationDelay: `${Math.random() * 0.9}s`,
    animationDuration: `${1.8 + Math.random() * 1.4}s`,
  },
}))
let timer: ReturnType<typeof setTimeout>
onMounted(() => (timer = setTimeout(() => emit('done'), 4_200)))
onBeforeUnmount(() => clearTimeout(timer))
</script>

<template>
  <div class="confetti" aria-hidden="true">
    <span v-for="(p, i) in pieces" :key="i" :style="p.style"><SuitMark :suit="p.suit" /></span>
  </div>
</template>
