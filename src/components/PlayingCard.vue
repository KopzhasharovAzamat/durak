<script setup lang="ts">
import { computed } from 'vue'
import { rankOf, suitOf, type Card } from '../game/cards'
import { SUIT_PATHS } from './SuitMark.vue'

const props = defineProps<{ card: Card }>()
const NAMES = { S: 'пик', C: 'треф', D: 'бубен', H: 'червей' }
/** Где стоят знаки масти на карте 64×90 */
const PIPS: Record<string, [number, number][]> = {
  6: [[25, 24], [45, 24], [25, 45], [45, 45], [25, 66], [45, 66]],
  7: [[25, 24], [45, 24], [35, 34.5], [25, 45], [45, 45], [25, 66], [45, 66]],
  8: [[25, 24], [45, 24], [35, 34.5], [25, 45], [45, 45], [35, 55.5], [25, 66], [45, 66]],
  9: [[25, 21], [45, 21], [25, 37], [45, 37], [35, 45], [25, 53], [45, 53], [25, 69], [45, 69]],
  10: [[25, 21], [45, 21], [35, 29], [25, 37], [45, 37], [25, 53], [45, 53], [35, 61], [25, 69], [45, 69]],
}
const suit = computed(() => suitOf(props.card))
const rank = computed(() => rankOf(props.card))
const path = computed(() => SUIT_PATHS[suit.value])
</script>

<template>
  <span
    class="card"
    :class="{ red: suit === 'D' || suit === 'H' }"
    role="img"
    :aria-label="`${rank} ${NAMES[suit]}`"
    :data-rank="rank"
  >
    <svg viewBox="0 0 64 90" aria-hidden="true">
      <template v-for="turn in [0, 180]" :key="turn">
        <g :transform="`rotate(${turn} 32 45)`">
          <text x="9.500" y="16" class="rank" :textLength="rank === '10' ? 13 : undefined">{{ rank }}</text>
          <path :d="path" transform="translate(4.500 19) scale(.5)" fill="currentColor" />
          <!-- Фигуры: половина рисунка, вторая получается поворотом -->
          <g v-if="rank === 'K'">
            <path d="M12 45c1-8 8-11 20-11s19 3 20 11Z" fill="currentColor" />
            <path d="m26 34 6 11 6-11Z" class="gold" />
            <path d="M25 21h14v8c0 5-3 9-7 9s-7-4-7-9Z" class="skin" />
            <path d="M25 28c2 2 4 1 7 1s5 1 7-1c0 7-3 13-7 13s-7-6-7-13Z" class="ink" />
            <path d="m23 22-1-11 5 4 5-6 5 6 5-4-1 11Z" class="gold" />
          </g>
          <g v-else-if="rank === 'Q'">
            <path d="M23 24c0-8 4-11 9-11s9 3 9 11c0 6 2 9 4 12H19c2-3 4-6 4-12Z" class="ink" />
            <path d="M13 45c2-8 8-10 19-10s17 2 19 10Z" fill="currentColor" />
            <path d="M26 35h12l-6 7Z" class="skin" />
            <ellipse cx="32" cy="26.500" rx="6.200" ry="8" class="skin" />
            <path d="m24 18 2-7 3 3 3-6 3 6 3-3 2 7c-5-2-11-2-16 0Z" class="gold" />
          </g>
          <g v-else-if="rank === 'J'">
            <path d="M12 45c2-8 8-10 20-10s18 2 20 10Z" fill="currentColor" />
            <path d="m24 35 8 5 8-5 1 5-9 5-9-5Z" class="gold" />
            <path d="M25 20h14v8c0 5-3 8-7 8s-7-3-7-8Z" class="skin" />
            <path d="M24 20h3v10c-2 0-3-1-3-3Zm13 0h3v7c0 2-1 3-3 3Z" class="ink" />
            <path d="M21 21c1-7 7-9 13-8 5 0 8 3 9 8-7-2-15-2-22 0Z" fill="currentColor" />
            <path d="M40 15c3-1 7-5 8-9-6 0-10 3-11 8Z" class="gold" />
          </g>
        </g>
      </template>
      <path v-if="rank === 'A'" :d="path" transform="translate(16 29) scale(1.600)" fill="currentColor" />
      <g v-else-if="PIPS[rank]">
        <path
          v-for="[x, y] in PIPS[rank]"
          :key="`${x}-${y}`"
          :d="path"
          :transform="`translate(${x - 3} ${y}) scale(${y > 45 ? -0.62 : 0.62}) translate(-10 -10)`"
          fill="currentColor"
        />
      </g>
    </svg>
  </span>
</template>
