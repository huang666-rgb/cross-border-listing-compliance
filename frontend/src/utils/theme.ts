import { ref } from 'vue'

export type Theme = 'light' | 'dark'

const STORAGE_KEY = 'copy-theme'

function readTheme(): Theme {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved === 'light' || saved === 'dark') return saved
  } catch {
    // 忽略隐私模式下的存储异常
  }
  return 'dark'
}

export const theme = ref<Theme>(readTheme())

export function applyTheme(next: Theme) {
  theme.value = next
  document.documentElement.classList.toggle('dark', next === 'dark')
  try {
    localStorage.setItem(STORAGE_KEY, next)
  } catch {
    // 忽略隐私模式下的存储异常
  }
}

export function toggleTheme() {
  applyTheme(theme.value === 'dark' ? 'light' : 'dark')
}

export function initTheme() {
  applyTheme(theme.value)
}
