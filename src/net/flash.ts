import { ref, type Ref } from 'vue'

const SHOW_FOR = 4_000

/** Ошибка, которая сама исчезает. Повторная показывается заново полный срок */
export function flashError(): { error: Ref<string | null>; show(message: string): void; stop(): void } {
  const error = ref<string | null>(null)
  let timer: ReturnType<typeof setTimeout> | undefined
  return {
    error,
    show(message) {
      clearTimeout(timer)
      error.value = message
      timer = setTimeout(() => (error.value = null), SHOW_FOR)
    },
    stop: () => clearTimeout(timer),
  }
}
