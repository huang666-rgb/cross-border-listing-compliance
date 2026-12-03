<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import axios from 'axios'
import { Lock, MagicStick, Moon, Sunny, User } from '@element-plus/icons-vue'
import { login, register } from '@/api/auth'
import { useUserStore } from '@/stores/user'
import { theme, toggleTheme } from '@/utils/theme'

const router = useRouter()
const route = useRoute()
const userStore = useUserStore()

const mode = ref<'login' | 'register'>('login')
const isRegister = computed(() => mode.value === 'register')

/** 账号规则：字母开头，6-20 位字母/数字/下划线/减号 */
const accountPattern = /^[A-Za-z][A-Za-z0-9_-]{5,19}$/
/** 密码规则（对齐抖音）：8-20 位，同时包含字母和数字，可含英文符号、不能有空格 */
const passwordPattern = /^(?=.*[A-Za-z])(?=.*\d)[\x21-\x7e]{8,20}$/

const form = reactive({
  username: '',
  password: '',
  confirmPassword: '',
})

const loading = ref(false)

const buddyMessages = [
  '今天也辛苦啦，先深呼吸，再慢慢来。',
  '别急，好文案都是一点点磨出来的。',
  '你已经比昨天更靠近目标一点点了。',
  '写完这一条，记得给自己泡杯热茶。',
  '地球另一端，有人正等着读懂你的商品。',
  '慢一点也没关系，方向对就好。',
  '语言不一样，真诚是相通的。',
  '你的认真，订单会替你记得。',
]

const bubbleText = ref('')
const bubbleVisible = ref(false)
const buddyHop = ref(false)
const buddyWrap = ref<HTMLElement | null>(null)
const buddyOffset = ref(0)
const buddyFacing = ref<1 | -1>(1)
const bubbleSide = ref<'right' | 'left'>('right')
let hideTimer: number | undefined
let hopTimer: number | undefined
let roamTimer: number | undefined

function roamStep() {
  const wrap = buddyWrap.value
  const panel = wrap?.parentElement
  if (!wrap || !panel || !wrap.offsetWidth) return

  const max = Math.max(0, panel.clientWidth - wrap.offsetWidth - 28)
  if (max < 24) return

  // 只在左侧空白区域漫游，避免走到图片卡上方
  const gallery = panel.querySelector<HTMLElement>('.brand-gallery')
  const limit = gallery
    ? Math.min(max, gallery.offsetLeft - wrap.offsetWidth - 18)
    : max
  if (limit < 24) return

  let next = Math.round(Math.random() * limit)
  // 目的地太近就换到另一端，避免原地抖动
  if (Math.abs(next - buddyOffset.value) < limit * 0.25) {
    next = buddyOffset.value < limit / 2 ? limit : 0
  }

  buddyFacing.value = next >= buddyOffset.value ? 1 : -1
  buddyOffset.value = next
  bubbleSide.value = next + wrap.offsetWidth / 2 > panel.clientWidth / 2 ? 'left' : 'right'
}

function scheduleRoam() {
  roamTimer = window.setTimeout(() => {
    roamStep()
    scheduleRoam()
  }, 2600 + Math.random() * 2400)
}

function tapBuddy() {
  const pool = buddyMessages.filter((item) => item !== bubbleText.value)
  bubbleText.value = pool[Math.floor(Math.random() * pool.length)] ?? bubbleText.value
  bubbleVisible.value = true
  buddyHop.value = true

  window.clearTimeout(hopTimer)
  hopTimer = window.setTimeout(() => {
    buddyHop.value = false
  }, 700)

  window.clearTimeout(hideTimer)
  hideTimer = window.setTimeout(() => {
    bubbleVisible.value = false
  }, 8000)
}

onMounted(() => {
  // 切换账号时由上一步带入用户名，预填到登录框
  const preset = route.query.username
  if (typeof preset === 'string' && preset) form.username = preset
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  scheduleRoam()
})

onBeforeUnmount(() => {
  window.clearTimeout(hideTimer)
  window.clearTimeout(hopTimer)
  window.clearTimeout(roamTimer)
})

function resolveErrorMessage(error: unknown, fallback = '登录失败，请稍后重试') {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as { message?: string | string[] } | undefined
    if (Array.isArray(data?.message)) return data.message.join('；')
    if (data?.message) return data.message
    return '无法连接后端，请确认 3000 端口服务已启动'
  }
  return fallback
}

function switchMode(next: 'login' | 'register') {
  mode.value = next
  form.password = ''
  form.confirmPassword = ''
}

async function handleLogin() {
  if (loading.value) return
  if (!form.username.trim()) {
    ElMessage.warning('请输入账号')
    return
  }
  if (!form.password) {
    ElMessage.warning('请输入密码')
    return
  }

  loading.value = true
  try {
    const user = await login(form.username.trim(), form.password)
    userStore.setUser(user)
    ElMessage.success(
      `登录成功，${user.displayName}（${user.role === 'admin' ? '管理员' : '卖家'}）`,
    )
    router.push('/products')
  } catch (error) {
    ElMessage.error(resolveErrorMessage(error))
  } finally {
    loading.value = false
  }
}

async function handleRegister() {
  if (loading.value) return

  const username = form.username.trim()
  if (!accountPattern.test(username)) {
    ElMessage.warning('账号需以字母开头，6-20 位字母/数字/下划线/减号')
    return
  }
  if (!passwordPattern.test(form.password)) {
    ElMessage.warning('密码需 8-20 位，且同时包含字母和数字')
    return
  }
  if (form.password !== form.confirmPassword) {
    ElMessage.warning('两次输入的密码不一致')
    return
  }

  loading.value = true
  try {
    const user = await register(username, form.password)
    userStore.setUser(user)
    ElMessage.success('注册成功，已自动登录')
    router.push('/products')
  } catch (error) {
    ElMessage.error(resolveErrorMessage(error, '注册失败，请稍后重试'))
  } finally {
    loading.value = false
  }
}

function handleSubmit() {
  if (mode.value === 'register') {
    void handleRegister()
    return
  }
  void handleLogin()
}
</script>

<template>
  <div class="login-page">
    <button
      class="theme-toggle"
      type="button"
      :title="theme === 'dark' ? '切换到浅色模式' : '切换到深色模式'"
      @click="toggleTheme"
    >
      <el-icon>
        <Sunny v-if="theme === 'dark'" />
        <Moon v-else />
      </el-icon>
    </button>

    <section class="brand-panel">
      <div class="brand-texture" aria-hidden="true" />

      <div class="brand-inner">
        <header class="brand-head">
          <div class="brand-lockup">
            <span class="brand-mark">
              <el-icon><MagicStick /></el-icon>
            </span>
            <span class="brand-word">
              <b>CrossCopy</b>
              <i>AI CONTENT STUDIO</i>
            </span>
          </div>
          <p class="brand-est">EST. 2019 · GLOBAL</p>
        </header>

        <div class="brand-main">
          <p class="eyebrow">GLOBAL COPY · LOCAL TONE</p>
          <h1 class="brand-title">
            让每件商品，<br />
            都说<span class="title-mark">当地人的话</span>。
          </h1>
          <p class="brand-desc">
            面向 Amazon、TikTok Shop 与独立站卖家，一次生成英、德、法、日、西五语种
            Listing 文案，直接可用。
          </p>
          <ul class="brand-chips">
            <li>Amazon</li>
            <li>TikTok Shop</li>
            <li>Temu</li>
            <li>Shopify</li>
          </ul>
        </div>

        <div class="brand-gallery">
          <article class="product-card">
            <div class="product-media">
              <img src="/login-products.jpg" alt="跨境选品示例" />
              <span class="product-tag">TOP PICKS</span>
              <div class="product-fade" aria-hidden="true" />
            </div>
            <div class="product-caption">
              <span class="live-dot" aria-hidden="true" />
              <div class="product-caption-text">
                <b>5 languages ready</b>
                <small>EN · DE · FR · ES · JA</small>
              </div>
            </div>
          </article>

          <figure class="photo-card">
            <img src="/login-global.jpg" alt="海外买家收到跨境包裹" />
            <figcaption class="photo-tag">GLOBAL SELLERS</figcaption>
          </figure>
        </div>
      </div>

      <div
        ref="buddyWrap"
        class="buddy-wrap"
        :style="{ transform: `translateX(${buddyOffset}px)` }"
      >
        <button
          class="buddy"
          type="button"
          aria-label="点我和小猫聊聊"
          @click="tapBuddy"
        >
          <span class="buddy-flip" :style="{ transform: `scaleX(${buddyFacing})` }">
            <svg
              class="buddy-svg"
              :class="{ 'is-hop': buddyHop }"
              viewBox="0 0 120 130"
              aria-hidden="true"
            >
              <ellipse class="cat-shadow" cx="58" cy="124" rx="31" ry="5.5" />

              <path class="cat-tail" d="M86 102 C 108 104 113 86 101 77" />

              <ellipse class="cat-body" cx="60" cy="92" rx="27" ry="25" />
              <ellipse class="cat-belly" cx="60" cy="98" rx="16" ry="15" />
              <ellipse class="cat-paw" cx="47" cy="113" rx="9.5" ry="6.4" />
              <ellipse class="cat-paw" cx="73" cy="113" rx="9.5" ry="6.4" />

              <g class="cat-head">
                <path class="cat-ear" d="M29 39 L24 12 L50 27 Z" />
                <path class="cat-ear-inner" d="M33 35 L30 20 L43 29 Z" />
                <path class="cat-ear" d="M91 39 L96 12 L70 27 Z" />
                <path class="cat-ear-inner" d="M87 35 L90 20 L77 29 Z" />

                <ellipse class="cat-face" cx="60" cy="55" rx="33" ry="30" />

                <path class="cat-stripe" d="M54 30 L52.5 37" />
                <path class="cat-stripe" d="M66 30 L67.5 37" />

                <g class="cat-eyes">
                  <ellipse class="cat-eye-white" cx="47" cy="55" rx="7.6" ry="8.8" />
                  <circle class="cat-pupil" cx="48" cy="56.4" r="4.1" />
                  <circle class="cat-glint" cx="46.2" cy="53.4" r="1.4" />

                  <ellipse class="cat-eye-white" cx="73" cy="55" rx="7.6" ry="8.8" />
                  <circle class="cat-pupil" cx="72" cy="56.4" r="4.1" />
                  <circle class="cat-glint" cx="70.2" cy="53.4" r="1.4" />
                </g>

                <ellipse class="cat-blush" cx="36" cy="68" rx="7" ry="4.2" />
                <ellipse class="cat-blush" cx="84" cy="68" rx="7" ry="4.2" />

                <path class="cat-nose" d="M56.6 63 L63.4 63 L60 67 Z" />
                <path class="cat-mouth" d="M60 67 C 60 71 56.4 72.4 54.2 70.2" />
                <path class="cat-mouth" d="M60 67 C 60 71 63.6 72.4 65.8 70.2" />

                <path class="cat-whisker" d="M34 62 L19 59" />
                <path class="cat-whisker" d="M34 67 L19 69" />
                <path class="cat-whisker" d="M86 62 L101 59" />
                <path class="cat-whisker" d="M86 67 L101 69" />
              </g>

              <path class="cat-collar" d="M39 81 Q60 90 81 81" />
              <circle class="cat-bell" cx="60" cy="88" r="4.6" />
              <path class="cat-bell-line" d="M57.2 88 H62.8" />
            </svg>
          </span>
        </button>

        <transition name="bubble">
          <div
            v-if="bubbleVisible"
            class="buddy-bubble"
            :class="{ 'is-left': bubbleSide === 'left' }"
            @click="tapBuddy"
          >
            <div class="bubble-head">
              <span class="bubble-dot" />
              <span>CrossCopy 小助手</span>
              <span class="bubble-hint">换一句 →</span>
            </div>
            <p class="bubble-text">{{ bubbleText }}</p>
          </div>
        </transition>
      </div>
    </section>

    <section class="form-panel">
      <div class="form-inner">
        <p class="form-eyebrow">{{ isRegister ? 'JOIN CROSSCOPY' : 'WELCOME BACK' }}</p>
        <h2 class="form-title">{{ isRegister ? '创建你的账号' : '登录工作台' }}</h2>
        <p class="form-sub">
          {{ isRegister ? '注册后即可使用 AI 文案与合规自检。' : '用你的账号继续创作跨境电商文案。' }}
        </p>

        <el-form
          class="login-form"
          :model="form"
          label-position="top"
          size="large"
          @submit.prevent="handleSubmit"
        >
          <el-form-item label="账号">
            <el-input
              v-model="form.username"
              :placeholder="isRegister ? '字母开头，6-20 位字母/数字/下划线/减号' : '请输入账号'"
              :prefix-icon="User"
              clearable
            />
          </el-form-item>

          <el-form-item label="密码">
            <el-input
              v-model="form.password"
              type="password"
              :placeholder="isRegister ? '8-20 位，同时包含字母和数字' : '请输入密码'"
              :prefix-icon="Lock"
              show-password
              @keyup.enter="handleSubmit"
            />
          </el-form-item>

          <el-form-item v-if="isRegister" label="确认密码">
            <el-input
              v-model="form.confirmPassword"
              type="password"
              placeholder="请再次输入密码"
              :prefix-icon="Lock"
              show-password
              @keyup.enter="handleSubmit"
            />
          </el-form-item>

          <el-button
            class="login-btn"
            size="large"
            :loading="loading"
            native-type="submit"
          >
            {{ isRegister ? '注册' : '登录' }}
            <span class="btn-en">{{ isRegister ? 'SIGN UP' : 'SIGN IN' }}</span>
          </el-button>
        </el-form>

        <p class="mode-switch">
          <template v-if="isRegister">
            已有账号？
            <button type="button" @click="switchMode('login')">返回登录</button>
          </template>
          <template v-else>
            还没有账号？
            <button type="button" @click="switchMode('register')">立即注册</button>
          </template>
        </p>

        <footer class="form-foot">
          <span>© 2026 CrossCopy</span>
          <span>support@crosscopy.io</span>
        </footer>
      </div>
    </section>
  </div>
</template>

<style scoped>
.login-page {
  --lp-brand-1: #f7fbf0;
  --lp-brand-2: #ecf6dd;
  --lp-brand-3: #dff0c8;
  --lp-form-1: #fefcf1;
  --lp-form-2: #fcf4da;
  --lp-form-3: #f8ecc7;
  --lp-input-bg: rgba(255, 255, 255, 0.82);
  --lp-brand-ink: var(--text-primary);
  --lp-brand-soft: var(--text-secondary);
  --lp-brand-dot: rgba(52, 74, 32, 0.13);
  --lp-surface: var(--panel);
  --lp-stroke: var(--stroke);
  --lp-form-bg: var(--app-bg);
  --lp-form-ink: var(--text-primary);
  --lp-form-soft: var(--text-secondary);
  --lp-accent: var(--primary);
  --lp-chip-bg: rgba(255, 255, 255, 0.72);
  --lp-chip-ink: rgba(37, 48, 25, 0.78);
  --lp-frame: rgba(255, 255, 255, 0.78);
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1.06fr) minmax(0, 1fr);
  width: 100%;
  min-height: 100vh;
  overflow: hidden;
  background-color: var(--app-bg);
  background-image: var(--body-glow);
  background-attachment: fixed;
  color: var(--text-primary);
}

html.dark .login-page {
  --lp-brand-1: #0b120a;
  --lp-brand-2: #101810;
  --lp-brand-3: #141c0e;
  --lp-form-1: #181609;
  --lp-form-2: #1b180d;
  --lp-form-3: #201c10;
  --lp-input-bg: var(--input-bg);
  --lp-brand-dot: rgba(255, 255, 255, 0.1);
  --lp-chip-bg: rgba(255, 255, 255, 0.05);
  --lp-chip-ink: var(--text-regular);
  --lp-frame: rgba(255, 255, 255, 0.1);
}

/* ——— 左侧品牌面板 ——— */
.brand-panel {
  position: relative;
  z-index: 0;
  display: flex;
  min-height: 100vh;
  overflow: hidden;
  background-color: var(--lp-brand-2);
  background-image:
    radial-gradient(120% 80% at 4% 0%, rgba(126, 176, 96, 0.22), transparent 62%),
    radial-gradient(85% 65% at 100% 100%, rgba(154, 191, 74, 0.16), transparent 60%),
    linear-gradient(160deg, var(--lp-brand-1) 0%, var(--lp-brand-2) 54%, var(--lp-brand-3) 100%);
}

.brand-texture {
  position: absolute;
  inset: 0;
  background-image: radial-gradient(var(--lp-brand-dot) 1px, transparent 1px);
  background-size: 22px 22px;
  opacity: 0.35;
  -webkit-mask-image: radial-gradient(ellipse at 20% 30%, #000 0%, transparent 68%);
  mask-image: radial-gradient(ellipse at 20% 30%, #000 0%, transparent 68%);
  pointer-events: none;
}

.brand-inner {
  position: relative;
  z-index: 1;
  display: flex;
  flex: 1;
  flex-direction: column;
  justify-content: space-between;
  gap: clamp(16px, 3vh, 28px);
  min-height: 0;
  padding: clamp(26px, 4.4vh, 40px) 48px clamp(24px, 4.2vh, 38px);
}

.brand-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.brand-lockup {
  display: flex;
  align-items: center;
  gap: 12px;
}

.brand-mark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  border-radius: 12px;
  background-image: linear-gradient(135deg, var(--primary), var(--primary-2));
  color: #fff;
  font-size: 19px;
  box-shadow: 0 8px 20px rgba(140, 164, 60, 0.3);
}

.brand-word {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.brand-word b {
  font-size: 17px;
  font-weight: 650;
  letter-spacing: -0.01em;
  color: var(--lp-brand-ink);
}

.brand-word i {
  font-style: normal;
  font-size: 9px;
  font-weight: 600;
  letter-spacing: 0.2em;
  color: var(--lp-brand-soft);
}

.brand-est {
  margin: 0;
  font-size: 9px;
  font-weight: 600;
  letter-spacing: 0.18em;
  color: var(--lp-brand-soft);
  white-space: nowrap;
}

.brand-main {
  max-width: 430px;
}

.eyebrow {
  margin: 0 0 14px;
  font-size: 11px;
  font-weight: 650;
  letter-spacing: 0.24em;
  color: var(--lp-brand-soft);
}

.brand-title {
  margin: 0 0 16px;
  font-size: clamp(28px, 2.7vw, 42px);
  font-weight: 600;
  line-height: 1.28;
  letter-spacing: -0.02em;
  color: var(--lp-brand-ink);
}

.title-mark {
  position: relative;
  white-space: nowrap;
  background-image: linear-gradient(transparent 64%, rgba(226, 190, 96, 0.42) 0);
}

.brand-desc {
  margin: 0 0 20px;
  font-size: 13.5px;
  line-height: 1.8;
  color: var(--lp-brand-soft);
}

.brand-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.brand-chips li {
  padding: 6px 12px;
  border: 1px solid rgba(90, 161, 90, 0.2);
  border-radius: 999px;
  background-color: var(--lp-chip-bg);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.04em;
  color: var(--lp-chip-ink);
}

.brand-gallery {
  display: flex;
  flex: 0 1 auto;
  align-items: flex-end;
  justify-content: space-between;
  gap: 22px;
  min-height: 0;
}

.product-card {
  width: 212px;
  flex: 0 0 212px;
  padding: 9px 9px 12px;
  border-radius: 18px;
  background-color: var(--panel);
  border: 1px solid var(--stroke);
  box-shadow: var(--shadow-card);
}

.product-media {
  position: relative;
  height: clamp(96px, 14vh, 132px);
  overflow: hidden;
  border-radius: 12px;
  background-color: var(--panel-soft);
}

.product-media img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: 50% 42%;
  transform: scale(1.1);
}

.product-fade {
  position: absolute;
  right: 0;
  bottom: 0;
  left: 0;
  height: 36px;
  background: linear-gradient(to top, var(--lp-brand-3), transparent);
}

.product-tag {
  position: absolute;
  top: 8px;
  left: 8px;
  padding: 3px 8px;
  border-radius: 999px;
  background-color: var(--panel);
  font-size: 8px;
  font-weight: 700;
  letter-spacing: 0.12em;
  color: var(--primary);
}

.product-caption {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 10px 4px 0;
}

.live-dot {
  flex: 0 0 auto;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background-color: var(--primary);
  box-shadow: 0 0 0 4px var(--primary-soft);
}

.product-caption-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.product-caption-text b {
  font-size: 12px;
  font-weight: 650;
  color: var(--text-primary);
}

.product-caption-text small {
  font-size: 9px;
  font-weight: 600;
  letter-spacing: 0.12em;
  color: var(--text-secondary);
}

.photo-card {
  position: relative;
  flex: 0 1 47%;
  height: clamp(190px, 36vh, 336px);
  margin: 0;
  overflow: hidden;
  border: 6px solid var(--lp-frame);
  border-radius: 22px;
  background-color: var(--lp-brand-2);
  box-shadow: var(--shadow-card);
}

.photo-card img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: 56% 10%;
}

.photo-tag {
  position: absolute;
  bottom: 12px;
  left: 12px;
  padding: 5px 10px;
  border-radius: 999px;
  background-color: var(--panel);
  font-size: 8px;
  font-weight: 700;
  letter-spacing: 0.16em;
  color: var(--text-primary);
}

/* ——— 左下角小猫咪 ——— */
.buddy-wrap {
  position: absolute;
  left: clamp(24px, 3.3vw, 48px);
  bottom: clamp(240px, 38vh, 392px);
  z-index: 2;
  display: flex;
  align-items: flex-end;
  transition: transform 2.6s cubic-bezier(0.45, 0.05, 0.55, 0.95);
  will-change: transform;
}

.buddy {
  padding: 0;
  border: none;
  background: none;
  cursor: pointer;
  line-height: 0;
  -webkit-tap-highlight-color: transparent;
}

.buddy-flip {
  display: block;
  transition: transform 0.35s ease;
}

.buddy-svg {
  --cat-fur: #fff4da;
  --cat-fur-deep: #ffe7b8;
  --cat-line: rgba(126, 100, 46, 0.22);
  --cat-pink: #ffb0b0;
  display: block;
  width: 106px;
  height: auto;
  transform-origin: 50% 100%;
  animation: buddy-float 4.4s ease-in-out infinite;
}

.buddy:hover .buddy-svg {
  filter: drop-shadow(0 12px 20px rgba(90, 161, 90, 0.32));
}

.buddy-svg.is-hop {
  animation: buddy-hop 0.62s ease-in-out;
}

@keyframes buddy-float {
  0%,
  100% {
    transform: translateY(0);
  }
  50% {
    transform: translateY(-7px);
  }
}

@keyframes buddy-hop {
  0% {
    transform: translateY(0) scale(1);
  }
  28% {
    transform: translateY(-14px) scale(1.06, 0.95);
  }
  55% {
    transform: translateY(0) scale(0.96, 1.05);
  }
  78% {
    transform: translateY(-4px) scale(1);
  }
  100% {
    transform: translateY(0) scale(1);
  }
}

.cat-shadow {
  fill: rgba(70, 92, 44, 0.16);
}

.cat-tail {
  fill: none;
  stroke: var(--cat-fur);
  stroke-width: 9;
  stroke-linecap: round;
  transform-box: view-box;
  transform-origin: 86px 102px;
  animation: cat-tail-wiggle 3.2s ease-in-out infinite;
}

.cat-body,
.cat-face,
.cat-paw,
.cat-ear {
  fill: var(--cat-fur);
  stroke: var(--cat-line);
  stroke-width: 1.2;
}

.cat-belly {
  fill: var(--cat-fur-deep);
  opacity: 0.6;
}

.cat-ear-inner {
  fill: var(--cat-pink);
  opacity: 0.8;
}

.cat-stripe {
  fill: none;
  stroke: rgba(200, 160, 96, 0.55);
  stroke-width: 2;
  stroke-linecap: round;
}

.cat-eye-white {
  fill: #fff;
}

.cat-pupil {
  fill: #3b3226;
}

.cat-glint {
  fill: #fff;
}

.cat-eyes {
  transform-box: view-box;
  transform-origin: 60px 55px;
  animation: buddy-blink 5.6s ease-in-out infinite;
}

.cat-blush {
  fill: rgba(255, 150, 150, 0.35);
}

.cat-nose {
  fill: #ff9aa2;
}

.cat-mouth {
  fill: none;
  stroke: #bd8f72;
  stroke-width: 1.6;
  stroke-linecap: round;
}

.cat-whisker {
  fill: none;
  stroke: rgba(126, 100, 46, 0.4);
  stroke-width: 1.4;
  stroke-linecap: round;
}

.cat-collar {
  fill: none;
  stroke: var(--primary);
  stroke-width: 3.4;
  stroke-linecap: round;
}

.cat-bell {
  fill: var(--primary-2);
  stroke: rgba(126, 100, 46, 0.3);
  stroke-width: 1;
}

.cat-bell-line {
  stroke: rgba(126, 100, 46, 0.5);
  stroke-width: 1.4;
}

html.dark .cat-shadow {
  fill: rgba(0, 0, 0, 0.42);
}

html.dark .cat-stripe {
  stroke: rgba(255, 226, 174, 0.5);
}

html.dark .cat-whisker {
  stroke: rgba(255, 245, 220, 0.4);
}

@keyframes cat-tail-wiggle {
  0%,
  100% {
    transform: rotate(-5deg);
  }
  50% {
    transform: rotate(7deg);
  }
}

@keyframes buddy-blink {
  0%,
  90%,
  100% {
    transform: scaleY(1);
  }
  93%,
  95% {
    transform: scaleY(0.12);
  }
}

.buddy-bubble {
  position: absolute;
  left: calc(100% + 14px);
  bottom: 28px;
  width: 264px;
  padding: 12px 14px 10px;
  border: 1px solid var(--stroke);
  border-radius: 16px;
  background-color: var(--panel);
  box-shadow: var(--shadow-card);
  transform-origin: left bottom;
  cursor: pointer;
}

.buddy-bubble::before {
  content: '';
  position: absolute;
  left: -6px;
  bottom: 28px;
  width: 11px;
  height: 11px;
  border-bottom: 1px solid var(--stroke);
  border-left: 1px solid var(--stroke);
  background-color: var(--panel);
  transform: rotate(45deg);
}

.buddy-bubble.is-left {
  left: auto;
  right: calc(100% + 14px);
  transform-origin: right bottom;
}

.buddy-bubble.is-left::before {
  left: auto;
  right: -6px;
  border-bottom: none;
  border-left: none;
  border-top: 1px solid var(--stroke);
  border-right: 1px solid var(--stroke);
}

.bubble-head {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 10px;
  font-weight: 650;
  letter-spacing: 0.08em;
  color: var(--text-secondary);
  white-space: nowrap;
}

.bubble-dot {
  flex: 0 0 auto;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background-color: var(--green);
  box-shadow: 0 0 0 3px var(--primary-soft);
}

.bubble-text {
  margin: 6px 0 0;
  font-size: 13px;
  line-height: 1.6;
  color: var(--text-primary);
}

.bubble-hint {
  margin-left: auto;
  font-size: 10px;
  font-weight: 500;
  letter-spacing: 0.02em;
  color: var(--text-secondary);
}

.bubble-enter-active,
.bubble-leave-active {
  transition:
    opacity 0.22s ease,
    transform 0.22s ease;
}

.bubble-enter-from,
.bubble-leave-to {
  opacity: 0;
  transform: translateY(6px) scale(0.96);
}

@media (prefers-reduced-motion: reduce) {
  .buddy-svg,
  .cat-tail,
  .cat-eyes {
    animation: none;
  }

  .buddy-wrap {
    transition: none;
  }
}

/* 矮屏下左侧留白变窄，缩小小猫并下移，避免压住平台标签 */
@media (max-height: 820px) {
  .buddy-wrap {
    bottom: clamp(150px, 26vh, 260px);
  }

  .buddy-svg {
    width: 88px;
  }

  .buddy-bubble {
    width: 232px;
    bottom: 20px;
    padding: 10px 12px 9px;
  }
}

/* ——— 右侧表单面板 ——— */
.form-panel {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 76px 56px 56px;
  background-color: var(--lp-form-2);
  background-image:
    radial-gradient(85% 65% at 100% 0%, rgba(240, 206, 110, 0.26), transparent 62%),
    radial-gradient(70% 55% at 0% 100%, rgba(226, 190, 96, 0.18), transparent 60%),
    linear-gradient(170deg, var(--lp-form-1) 0%, var(--lp-form-2) 58%, var(--lp-form-3) 100%);
}

.form-inner {
  width: min(100%, 376px);
}

.form-eyebrow {
  margin: 0 0 10px;
  font-size: 10px;
  font-weight: 650;
  letter-spacing: 0.26em;
  color: var(--lp-accent);
}

.form-title {
  margin: 0 0 10px;
  font-size: 27px;
  font-weight: 620;
  letter-spacing: -0.01em;
  color: var(--lp-form-ink);
}

.form-sub {
  margin: 0 0 28px;
  font-size: 13px;
  line-height: 1.7;
  color: var(--lp-form-soft);
}

.login-form :deep(.el-form-item) {
  margin-bottom: 20px;
}

.login-form :deep(.el-form-item__label) {
  padding-bottom: 7px;
  font-size: 11px;
  font-weight: 650;
  letter-spacing: 0.14em;
  color: var(--lp-form-soft);
  line-height: 1.2;
}

.form-panel :deep(.el-input__wrapper) {
  height: 46px;
  padding: 1px 14px;
  border-radius: 12px;
  background-color: var(--lp-input-bg);
  box-shadow: 0 0 0 1px var(--lp-stroke) inset;
  transition: box-shadow 0.18s ease;
}

.form-panel :deep(.el-input__wrapper:hover) {
  box-shadow: 0 0 0 1px var(--stroke-strong) inset;
}

.form-panel :deep(.el-input__wrapper.is-focus) {
  box-shadow:
    0 0 0 1px var(--primary) inset,
    0 0 0 3px var(--primary-soft);
}

.form-panel :deep(.el-input__inner) {
  color: var(--text-primary);
  font-size: 13.5px;
}

.form-panel :deep(.el-input__inner::placeholder) {
  color: var(--text-secondary);
}

.login-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  width: 100%;
  height: 48px;
  margin-top: 4px;
  border: none;
  border-radius: 12px;
  background-image: linear-gradient(135deg, #59a35c, #9abf4a);
  color: #fff;
  font-size: 14px;
  font-weight: 600;
  letter-spacing: 0.06em;
  box-shadow: 0 12px 30px rgba(138, 164, 60, 0.3);
  transition:
    background-image 0.2s ease,
    box-shadow 0.2s ease,
    transform 0.16s ease;
}

.login-btn:hover,
.login-btn:focus-visible {
  background-image: linear-gradient(135deg, #6fb673, #adcf5c);
  color: #fff;
  transform: translateY(-1px);
  box-shadow: 0 16px 34px rgba(138, 164, 60, 0.38);
}

.btn-en {
  font-size: 9px;
  font-weight: 600;
  letter-spacing: 0.2em;
  opacity: 0.55;
}

html.dark .login-btn {
  box-shadow: 0 12px 30px rgba(120, 150, 50, 0.26);
}

.mode-switch {
  margin: 14px 0 0;
  text-align: center;
  font-size: 12px;
  color: var(--lp-form-soft);
}

.mode-switch button {
  padding: 0;
  border: none;
  background: none;
  color: var(--lp-accent);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

.mode-switch button:hover {
  text-decoration: underline;
}

.form-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 30px;
  font-size: 10.5px;
  letter-spacing: 0.04em;
  color: var(--lp-form-soft);
}

.theme-toggle {
  position: absolute;
  top: 24px;
  right: 26px;
  z-index: 10;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 38px;
  height: 38px;
  border: 1px solid var(--stroke);
  border-radius: 50%;
  background-color: var(--lp-input-bg);
  color: var(--text-regular);
  font-size: 16px;
  cursor: pointer;
  transition: color 0.2s ease, border-color 0.2s ease;
}

.theme-toggle:hover {
  border-color: rgba(90, 161, 90, 0.48);
  color: var(--primary);
}

@media (max-width: 1100px) {
  .brand-inner {
    padding: 34px 32px 32px;
  }

  .product-card {
    width: 188px;
    flex-basis: 188px;
  }

  .form-panel {
    padding: 68px 36px 44px;
  }
}

@media (max-width: 960px) {
  .login-page {
    display: block;
    min-height: 100vh;
    overflow-y: auto;
  }

  .brand-panel {
    min-height: 0;
  }

  .brand-inner {
    gap: 20px;
    padding: 26px 24px 24px;
  }

  .brand-est {
    display: none;
  }

  .buddy-wrap {
    display: none;
  }

  .brand-main {
    max-width: 100%;
  }

  .brand-title {
    font-size: clamp(24px, 6.4vw, 30px);
    margin-bottom: 12px;
  }

  .brand-desc {
    margin-bottom: 14px;
    font-size: 12.5px;
    line-height: 1.7;
  }

  .brand-gallery {
    gap: 14px;
  }

  .product-card {
    display: none;
  }

  .photo-card {
    flex: 1 1 100%;
    height: 240px;
    border-radius: 18px;
  }

  .photo-card img {
    object-position: 54% 22%;
  }

  .photo-tag {
    bottom: 9px;
    left: 9px;
  }

  .form-panel {
    padding: 40px 24px 44px;
  }

  .theme-toggle {
    top: 16px;
    right: 16px;
  }

  .form-title {
    font-size: 24px;
  }

  .form-sub {
    margin-bottom: 22px;
  }
}

@media (max-width: 420px) {
  .brand-inner {
    padding: 22px 18px 20px;
  }

  .form-panel {
    padding: 32px 18px 36px;
  }
}
</style>
