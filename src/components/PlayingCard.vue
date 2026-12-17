<script setup lang="ts">
import { computed } from 'vue'
import { rankOf, suitOf, type Card } from '../game/cards'

const props = defineProps<{ card: Card }>()
const SYMBOLS = { S: '♠', C: '♣', D: '♦', H: '♥' }
const NAMES = { S: 'пик', C: 'треф', D: 'бубен', H: 'червей' }
const suit = computed(() => suitOf(props.card))
const rank = computed(() => rankOf(props.card))
</script>

<template>
  <span class="card" :class="{ red: suit === 'D' || suit === 'H' }" role="img" :aria-label="`${rank} ${NAMES[suit]}`">
    <span class="corner">{{ rank }}<br />{{ SYMBOLS[suit] }}</span>
    <span class="pip">{{ SYMBOLS[suit] }}</span>
  </span>
</template>
