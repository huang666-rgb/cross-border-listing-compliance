import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import type { LoginUser, UserRole } from '@/api/auth'

const STORAGE_KEY = 'crosscopy_user'
/** 本地记住的账号列表（微信式多账号切换用） */
const ACCOUNTS_KEY = 'crosscopy_accounts'

function readStoredUser(): LoginUser | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as LoginUser
    if (!parsed?.username || !parsed?.role) return null
    return parsed
  } catch {
    return null
  }
}

function readSavedAccounts(): LoginUser[] {
  try {
    const raw = localStorage.getItem(ACCOUNTS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as LoginUser[]
    if (!Array.isArray(parsed)) return []
    return parsed.filter((item) => item?.username && item?.role)
  } catch {
    return []
  }
}

export const useUserStore = defineStore('user', () => {
  const current = ref<LoginUser | null>(readStoredUser())
  /** 登录过的账号，含各自会话 token，供直接切换 */
  const savedAccounts = ref<LoginUser[]>(readSavedAccounts())

  const userId = computed(() => current.value?.id ?? 0)
  const role = computed<UserRole | null>(() => current.value?.role ?? null)
  const username = computed(() => current.value?.username ?? '')
  const displayName = computed(() => current.value?.displayName ?? '')

  const isAdmin = computed(() => role.value === 'admin')
  const roleLabel = computed(() => {
    if (role.value === 'admin') return '管理员'
    if (role.value === 'seller') return '卖家'
    return '未登录'
  })

  function persistAccounts() {
    localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(savedAccounts.value))
  }

  function setUser(user: LoginUser) {
    current.value = user
    localStorage.setItem(STORAGE_KEY, JSON.stringify(user))
    // 登录即记住该账号；已存在则更新（token 每次登录会变）
    const index = savedAccounts.value.findIndex((item) => item.username === user.username)
    if (index >= 0) savedAccounts.value[index] = { ...user }
    else savedAccounts.value.push({ ...user })
    persistAccounts()
  }

  function logout() {
    current.value = null
    localStorage.removeItem(STORAGE_KEY)
  }

  /** 直接切换到某个已记住的账号（无需密码）；成功返回 true */
  function switchAccount(accountUsername: string): boolean {
    const target = savedAccounts.value.find((item) => item.username === accountUsername)
    if (!target) return false
    current.value = { ...target }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(current.value))
    return true
  }

  /** 从切换列表移除某个账号 */
  function removeAccount(accountUsername: string) {
    savedAccounts.value = savedAccounts.value.filter(
      (item) => item.username !== accountUsername,
    )
    persistAccounts()
    if (current.value?.username === accountUsername) logout()
  }

  return {
    userId,
    role,
    username,
    displayName,
    isAdmin,
    roleLabel,
    current,
    savedAccounts,
    setUser,
    logout,
    switchAccount,
    removeAccount,
  }
})
