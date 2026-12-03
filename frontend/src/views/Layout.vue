<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import {
  DataAnalysis,
  Document,
  Goods,
  MagicStick,
  CircleCheck,
  Moon,
  RefreshRight,
  Setting,
  Sunny,
  SwitchButton,
  TrendCharts,
  UserFilled,
} from '@element-plus/icons-vue'
import { useUserStore } from '@/stores/user'
import { theme, toggleTheme } from '@/utils/theme'

const route = useRoute()
const router = useRouter()
const userStore = useUserStore()

const switchDialogVisible = ref(false)

const displayRole = computed(() => (userStore.role ? userStore.roleLabel : '未登录'))
const displayName = computed(() => userStore.displayName || userStore.username || '未登录')
const avatarText = computed(() => displayName.value.slice(0, 1).toUpperCase())

const menus = computed(() => {
  const base = [
    { path: '/products', title: '商品管理', icon: Goods },
    { path: '/ai', title: 'AI 文案台', icon: MagicStick },
    { path: '/copies', title: '我的文案', icon: Document },
    { path: '/compliance', title: '合规自检', icon: CircleCheck },
    { path: '/dashboard', title: '数据看板', icon: DataAnalysis },
  ]
  if (userStore.isAdmin) {
    base.push({ path: '/users', title: '用户管理', icon: UserFilled })
    base.push({ path: '/platform', title: '全平台看板', icon: TrendCharts })
  }
  return base
})

function handleLogout() {
  userStore.logout()
  switchDialogVisible.value = false
  ElMessage.success('已退出登录')
  router.push('/login')
}

/** 切换账号：≥2 个已记住账号时弹出列表直接切换，否则去登录页添加账号 */
function handleSwitchAccount() {
  if (userStore.savedAccounts.length >= 2) {
    switchDialogVisible.value = true
    return
  }
  const currentName = userStore.username
  router.push({ name: 'login', query: currentName ? { username: currentName } : {} })
}

/** 直接切换到某个已记住的账号（无需密码） */
function switchTo(username: string) {
  if (username === userStore.username) return
  if (userStore.switchAccount(username)) {
    switchDialogVisible.value = false
    ElMessage.success(`已切换到 ${userStore.displayName || username}`)
    router.replace('/products')
  }
}

/** 账号设置菜单指令分发 */
function onAccountCommand(command: string) {
  if (command === 'switch') handleSwitchAccount()
  else if (command === 'logout') handleLogout()
}
</script>

<template>
  <el-container class="app-layout">
    <el-aside width="248px" class="app-aside">
      <div class="brand">
        <span class="brand-mark">
          <el-icon><MagicStick /></el-icon>
        </span>
        <div class="brand-text">
          <span class="brand-name">跨境文案助手</span>
          <span class="brand-sub">AI CONTENT STUDIO</span>
        </div>
      </div>

      <div class="aside-label">工作台</div>

      <el-menu :default-active="route.path" router class="app-menu">
        <el-menu-item v-for="item in menus" :key="item.path" :index="item.path">
          <el-icon><component :is="item.icon" /></el-icon>
          <span>{{ item.title }}</span>
        </el-menu-item>
      </el-menu>

      <div class="aside-promo">
        <div class="promo-icon">
          <el-icon><MagicStick /></el-icon>
        </div>
        <p class="promo-title">AI 文案生成</p>
        <p class="promo-desc">填写商品资料，一键生成多平台、多语种文案</p>
        <button class="promo-btn" type="button" @click="router.push('/ai')">
          立即开始
        </button>
      </div>
    </el-aside>

    <el-container class="app-body">
      <el-header height="72px" class="app-header">
        <div class="header-user">
          <button
            class="icon-btn"
            type="button"
            :title="theme === 'dark' ? '切换到浅色模式' : '切换到深色模式'"
            @click="toggleTheme"
          >
            <el-icon>
              <Sunny v-if="theme === 'dark'" />
              <Moon v-else />
            </el-icon>
          </button>
          <div class="user-chip">
            <div class="avatar">{{ avatarText }}</div>
            <div class="user-meta">
              <span class="user-name">{{ displayName }}</span>
              <span class="user-email">{{ displayRole }}</span>
            </div>
          </div>
          <el-dropdown trigger="click" placement="bottom-end" @command="onAccountCommand">
            <button class="icon-btn" type="button" title="账号设置">
              <el-icon><Setting /></el-icon>
            </button>
            <template #dropdown>
              <el-dropdown-menu class="account-menu">
                <div class="account-menu-head">
                  <div class="avatar">{{ avatarText }}</div>
                  <div class="account-menu-meta">
                    <span class="user-name">{{ displayName }}</span>
                    <span class="user-email">{{ displayRole }}</span>
                  </div>
                </div>
                <el-dropdown-item command="switch" divided>
                  <el-icon><RefreshRight /></el-icon>
                  <span>切换账号</span>
                </el-dropdown-item>
                <el-dropdown-item command="logout">
                  <el-icon><SwitchButton /></el-icon>
                  <span>退出登录</span>
                </el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </div>
      </el-header>

      <el-main class="app-main">
        <router-view />
      </el-main>
    </el-container>

    <!-- 微信式切换账号：点击已记住账号直接切换 -->
    <el-dialog
      v-model="switchDialogVisible"
      title="切换账号"
      width="360px"
      class="switch-dialog"
    >
      <div class="switch-list">
        <button
          v-for="account in userStore.savedAccounts"
          :key="account.username"
          type="button"
          class="switch-item"
          :class="{ active: account.username === userStore.username }"
          @click="switchTo(account.username)"
        >
          <span class="switch-avatar">{{ (account.displayName || account.username).slice(0, 1).toUpperCase() }}</span>
          <span class="switch-meta">
            <span class="switch-name">
              {{ account.displayName || account.username }}
              <em v-if="account.role === 'admin'">管理员</em>
            </span>
            <span class="switch-username">{{ account.username }}</span>
          </span>
          <span v-if="account.username === userStore.username" class="switch-current">当前</span>
          <el-icon v-else class="switch-arrow"><RefreshRight /></el-icon>
        </button>
      </div>
      <template #footer>
        <el-button @click="switchDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="handleLogout">登录其他账号</el-button>
      </template>
    </el-dialog>
  </el-container>
</template>

<style scoped>
.app-layout {
  height: 100%;
  background-color: transparent;
}

.app-body {
  background-color: transparent;
}

.app-aside {
  display: flex;
  flex-direction: column;
  padding: 18px 14px 16px;
  background-color: var(--sidebar-bg);
  border-right: 1px solid var(--stroke);
  backdrop-filter: blur(18px);
}

.brand {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 4px 6px 22px;
}

.brand-mark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  border-radius: 10px;
  background: linear-gradient(135deg, #59a35c, #9abf4a);
  color: #fff;
  font-size: 17px;
  box-shadow: 0 10px 24px rgba(138, 164, 60, 0.35);
}

.brand-text {
  display: flex;
  flex-direction: column;
  gap: 3px;
  flex: 1;
  min-width: 0;
}

.brand-name {
  font-size: 15px;
  font-weight: 650;
  letter-spacing: -0.01em;
  color: var(--text-primary);
}

.brand-sub {
  font-size: 9px;
  font-weight: 600;
  letter-spacing: 0.16em;
  color: var(--text-secondary);
}

.aside-label {
  padding: 0 10px 8px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.12em;
  color: var(--text-secondary);
  text-transform: uppercase;
}

.app-menu {
  flex: 1;
  padding: 0;
  border-right: none;
  background-color: transparent;
  overflow-y: auto;
}

.app-menu :deep(.el-menu-item) {
  height: 44px;
  line-height: 44px;
  margin: 4px 0;
  padding: 0 14px !important;
  border-radius: 11px;
  font-size: 14px;
  color: var(--text-regular);
}

.app-menu :deep(.el-menu-item .el-icon) {
  margin-right: 10px;
  font-size: 17px;
  color: var(--text-secondary);
  transition: color 0.2s ease;
}

.app-menu :deep(.el-menu-item:hover) {
  background-color: var(--chip-bg);
  color: var(--text-primary);
}

.app-menu :deep(.el-menu-item:hover .el-icon) {
  color: var(--text-primary);
}

.app-menu :deep(.el-menu-item.is-active) {
  background: linear-gradient(100deg, rgba(122, 175, 96, 0.24), rgba(226, 190, 96, 0.14));
  color: var(--text-primary);
  font-weight: 600;
  box-shadow: inset 0 0 0 1px rgba(90, 161, 90, 0.3);
}

.app-menu :deep(.el-menu-item.is-active .el-icon) {
  color: var(--primary);
}

.aside-promo {
  margin-top: 16px;
  padding: 16px;
  border-radius: var(--radius-lg);
  border: 1px solid rgba(90, 161, 90, 0.3);
  background:
    radial-gradient(120% 120% at 0% 0%, rgba(122, 175, 96, 0.24), transparent 60%),
    var(--panel-soft);
}

.promo-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  margin-bottom: 10px;
  border-radius: 9px;
  background: rgba(122, 175, 96, 0.2);
  color: var(--primary);
  font-size: 15px;
}

.promo-title {
  margin: 0 0 6px;
  font-size: 13px;
  font-weight: 600;
  color: var(--text-primary);
}

.promo-desc {
  margin: 0 0 12px;
  font-size: 12px;
  line-height: 1.6;
  color: var(--text-secondary);
}

.promo-btn {
  width: 100%;
  padding: 8px 0;
  border: none;
  border-radius: 10px;
  background-image: linear-gradient(135deg, #59a35c, #9abf4a);
  color: #fff;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  box-shadow: 0 8px 20px rgba(90, 161, 90, 0.3);
  transition: filter 0.2s ease;
}

.promo-btn:hover {
  filter: brightness(1.1);
}

.app-header {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 16px;
  padding: 0 24px;
  background-color: var(--header-bg);
  border-bottom: 1px solid var(--stroke);
  backdrop-filter: blur(16px);
}

.header-user {
  display: flex;
  align-items: center;
  gap: 12px;
}

.icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  border: 1px solid var(--stroke);
  background-color: var(--input-bg);
  color: var(--text-regular);
  font-size: 16px;
  cursor: pointer;
  transition:
    color 0.2s ease,
    border-color 0.2s ease;
}

.icon-btn:hover {
  border-color: rgba(90, 161, 90, 0.45);
  color: var(--primary);
}

/* 账号设置下拉菜单（仿微信：顶部账号信息 + 操作项） */
:deep(.account-menu) {
  min-width: 200px;
  padding: 6px;
}

.account-menu-head {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px 12px;
  margin-bottom: 4px;
  border-bottom: 1px solid var(--stroke);
}

.account-menu-meta {
  display: flex;
  flex-direction: column;
  gap: 2px;
  line-height: 1.2;
}

:deep(.account-menu .el-dropdown-menu__item) {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 38px;
  font-size: 13px;
}

:deep(.account-menu .el-dropdown-menu__item .el-icon) {
  font-size: 15px;
}

.user-chip {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 4px 12px 4px 4px;
  border-radius: 999px;
  border: 1px solid var(--stroke);
  background-color: var(--input-bg);
}

.avatar {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  background: linear-gradient(135deg, rgba(90, 161, 90, 0.95), rgba(200, 200, 90, 0.85));
  color: #fff;
  font-size: 13px;
  font-weight: 600;
}

.user-meta {
  display: flex;
  flex-direction: column;
  gap: 2px;
  line-height: 1.2;
}

.user-name {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-primary);
}

.user-email {
  font-size: 11px;
  color: var(--text-secondary);
}

.app-main {
  min-width: 0;
  padding: 22px 24px 32px;
  background-color: transparent;
  overflow: auto;
}

/* 切换账号弹窗 */
.switch-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.switch-item {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px solid var(--stroke);
  background-color: var(--input-bg);
  color: var(--text-regular);
  text-align: left;
  cursor: pointer;
  transition:
    border-color 0.2s ease,
    background-color 0.2s ease;
}

.switch-item:hover {
  border-color: rgba(90, 161, 90, 0.5);
  background-color: var(--chip-bg);
}

.switch-item.active {
  border-color: rgba(90, 161, 90, 0.55);
  background-color: var(--chip-bg);
  cursor: default;
}

.switch-avatar {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 38px;
  height: 38px;
  flex: none;
  border-radius: 50%;
  background: linear-gradient(135deg, rgba(90, 161, 90, 0.95), rgba(200, 200, 90, 0.85));
  color: #fff;
  font-size: 15px;
  font-weight: 600;
}

.switch-meta {
  display: flex;
  flex-direction: column;
  gap: 3px;
  flex: 1;
  min-width: 0;
}

.switch-name {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 14px;
  font-weight: 600;
  color: var(--text-primary);
}

.switch-name em {
  padding: 1px 6px;
  border-radius: 6px;
  background: rgba(122, 175, 96, 0.2);
  color: var(--primary);
  font-size: 10px;
  font-style: normal;
  font-weight: 500;
}

.switch-username {
  font-size: 12px;
  color: var(--text-secondary);
}

.switch-current {
  font-size: 12px;
  color: var(--primary);
}

.switch-arrow {
  font-size: 15px;
  color: var(--text-secondary);
}

@media (max-width: 700px) {
  .app-aside {
    display: none;
  }
}
</style>
