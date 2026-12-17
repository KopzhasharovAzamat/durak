<script setup lang="ts">
import { soundOn, toggleSound } from '../ui/sound'
</script>

<template>
  <button type="button" class="plain" :aria-pressed="soundOn" @click="toggleSound">
    {{ soundOn ? 'Звук включён' : 'Звук выключен' }}
  </button>
</template>
