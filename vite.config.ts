import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  // Относительные пути: приложение работает из любой папки хостинга
  base: './',
  plugins: [vue()],
  test: {
    environment: 'jsdom',
  },
})
