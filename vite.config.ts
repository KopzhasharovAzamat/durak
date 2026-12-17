import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  // Относительные пути: приложение работает из любой папки хостинга
  base: './',
  plugins: [vue()],
  // Сервер собирается в один файл вместе с зависимостями
  ssr: { noExternal: true, external: ['bufferutil', 'utf-8-validate'] },
  server: {
    proxy: {
      '/api': 'http://127.0.0.1:8090',
      '/ws': { target: 'ws://127.0.0.1:8090', ws: true },
    },
  },
  test: {
    environment: 'jsdom',
  },
})
