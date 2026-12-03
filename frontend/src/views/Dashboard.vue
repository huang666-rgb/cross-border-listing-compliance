<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import {
  ArrowRight,
  ChatLineRound,
  Collection,
  Document,
  Goods,
  MagicStick,
  Plus,
  Refresh,
  TrendCharts,
} from '@element-plus/icons-vue'
import { fetchDashboardSummary, type DashboardSummary } from '@/api/dashboard'
import EmptyHint from '@/components/EmptyHint.vue'
import { useUserStore } from '@/stores/user'
import type { EChartsOption } from 'echarts'

const userStore = useUserStore()

const loading = ref(false)
const summary = ref<DashboardSummary | null>(null)

async function loadSummary() {
  loading.value = true
  try {
    summary.value = await fetchDashboardSummary(userStore.userId)
  } catch {
    ElMessage.error('看板数据读取失败，请稍后重试')
  } finally {
    loading.value = false
  }
}

onMounted(loadSummary)

const displayName = computed(() => userStore.displayName || userStore.username || '用户')

const stats = computed(() => {
  const data = summary.value
  return [
    {
      label: '本月生成数',
      caption: '本月累计生成文案',
      value: data?.monthCount ?? 0,
      icon: Document,
      tone: 'brand',
    },
    {
      label: '我的文案数',
      caption: '全部已保存文案',
      value: data?.totalCopies ?? 0,
      icon: Collection,
      tone: 'green',
    },
    {
      label: '覆盖语种数',
      caption: '已生成的目标语言',
      value: data?.languageCount ?? 0,
      icon: ChatLineRound,
      tone: 'orange',
    },
    {
      label: '采纳率',
      caption: '已采用文案占比',
      value: data?.adoptionRate ?? 0,
      suffix: '%',
      icon: TrendCharts,
      tone: 'blue',
    },
  ]
})

const quickActions = [
  {
    title: 'AI 文案台',
    desc: '一次生成多平台、多语种文案',
    path: '/ai',
    icon: MagicStick,
    tone: 'brand',
  },
  {
    title: '商品管理',
    desc: '维护商品资料与批量导入',
    path: '/products',
    icon: Goods,
    tone: 'green',
  },
  {
    title: '我的文案',
    desc: '查看、筛选与导出已保存文案',
    path: '/copies',
    icon: Document,
    tone: 'orange',
  },
]

const trend = computed(() => summary.value?.trend ?? [])
const languages = computed(() => summary.value?.languages ?? [])
const totalCopies = computed(() => summary.value?.totalCopies ?? 0)

/* ---------- ECharts Option ---------- */

const PIE_COLORS = ['#4f9d57', '#f59e0b', '#3b82f6', '#8b5cf6', '#ec4899', '#06b6d4', '#ef4444']

const trendOption = computed<EChartsOption>(() => ({
  tooltip: {
    trigger: 'axis',
    axisPointer: { type: 'shadow' },
    backgroundColor: 'rgba(255,255,255,0.96)',
    borderColor: '#e5e7eb',
    borderWidth: 1,
    textStyle: { color: '#374151', fontSize: 12 },
    formatter: (params: any) => {
      const p = Array.isArray(params) ? params[0] : params
      return `${p.axisValue}<br/>生成数：<b>${p.data}</b>`
    },
  },
  grid: { left: 32, right: 16, top: 16, bottom: 28, containLabel: true },
  xAxis: {
    type: 'category',
    data: trend.value.map((p) => p.label),
    axisLine: { lineStyle: { color: '#e5e7eb' } },
    axisLabel: { color: '#9ca3af', fontSize: 12 },
    axisTick: { show: false },
  },
  yAxis: {
    type: 'value',
    splitLine: { lineStyle: { color: '#f3f4f6', type: 'dashed' } },
    axisLabel: { color: '#9ca3af', fontSize: 12 },
  },
  series: [
    {
      name: '生成数',
      type: 'bar',
      data: trend.value.map((p) => p.count),
      barWidth: '48%',
      itemStyle: {
        borderRadius: [6, 6, 0, 0],
        color: {
          type: 'linear',
          x: 0,
          y: 0,
          x2: 0,
          y2: 1,
          colorStops: [
            { offset: 0, color: '#9abf4a' },
            { offset: 1, color: '#4f9d57' },
          ],
        },
      },
      emphasis: { itemStyle: { shadowBlur: 8, shadowColor: 'rgba(79,157,87,0.35)' } },
    },
  ],
}))

const pieOption = computed<EChartsOption>(() => ({
  tooltip: {
    trigger: 'item',
    backgroundColor: 'rgba(255,255,255,0.96)',
    borderColor: '#e5e7eb',
    borderWidth: 1,
    textStyle: { color: '#374151', fontSize: 12 },
    formatter: '{b}: {c} 条 ({d}%)',
  },
  legend: {
    bottom: 0,
    icon: 'circle',
    itemWidth: 8,
    itemHeight: 8,
    textStyle: { color: '#6b7280', fontSize: 12 },
  },
  color: PIE_COLORS,
  series: [
    {
      name: '语种占比',
      type: 'pie',
      radius: ['52%', '74%'],
      center: ['50%', '42%'],
      avoidLabelOverlap: true,
      itemStyle: { borderRadius: 4, borderColor: '#fff', borderWidth: 2 },
      label: { show: false },
      emphasis: {
        scale: true,
        scaleSize: 6,
        label: { show: true, fontSize: 13, fontWeight: 600 },
      },
      data: languages.value.map((item) => ({
        name: item.language,
        value: item.count,
      })),
    },
  ],
}))

/* ---------- Resize ---------- */
function handleResize() {
  // vue-echarts 组件会自动监听 resize，这里预留全局 handler
}

onMounted(() => window.addEventListener('resize', handleResize))
onBeforeUnmount(() => window.removeEventListener('resize', handleResize))
</script>

<template>
  <div class="dashboard">
    <div class="dash-head">
      <div>
        <h2 class="dash-title">欢迎回来，{{ displayName }}</h2>
        <p class="dash-sub">这是你的创作数据概览，随时掌握文案生产情况。</p>
      </div>
      <div class="dash-actions">
        <el-button :icon="Refresh" :loading="loading" @click="loadSummary">刷新数据</el-button>
        <el-button type="primary" :icon="Plus" @click="$router.push('/ai')">AI 文案台</el-button>
      </div>
    </div>

    <!-- 指标卡：Element Plus el-card + el-statistic -->
    <el-row :gutter="16" v-loading="loading">
      <el-col :xs="12" :sm="12" :md="6" v-for="item in stats" :key="item.label">
        <el-card shadow="hover" class="stat-card" :class="item.tone">
          <template #header>
            <div class="stat-top">
              <span class="stat-label">{{ item.label }}</span>
              <span class="stat-icon" :class="item.tone">
                <el-icon><component :is="item.icon" /></el-icon>
              </span>
            </div>
          </template>
          <el-statistic
            :value="item.value"
            :suffix="item.suffix"
            class="stat-value"
          />
          <div class="stat-caption">{{ item.caption }}</div>
        </el-card>
      </el-col>
    </el-row>

    <!-- 图表区 -->
    <el-row :gutter="16">
      <!-- 趋势图：vue-echarts bar -->
      <el-col :xs="24" :md="15">
        <el-card shadow="hover" class="panel trend-panel">
          <template #header>
            <div class="panel-head">
              <div>
                <span class="panel-title">近 7 天生成趋势</span>
                <span class="panel-sub">按天统计已生成的文案数量</span>
              </div>
              <el-tag type="info" effect="plain" class="panel-tag">最近 7 天</el-tag>
            </div>
          </template>
          <div v-if="totalCopies > 0" class="chart-wrap chart-wrap--trend">
            <v-chart
              :option="trendOption"
              autoresize
              class="echarts"
              not-merge
            />
          </div>
          <EmptyHint v-else text="暂无数据，生成文案后自动统计" :size="64" />
        </el-card>
      </el-col>

      <!-- 语种占比：vue-echarts pie + el-progress -->
      <el-col :xs="24" :md="9">
        <el-card shadow="hover" class="panel lang-panel">
          <template #header>
            <div class="panel-head">
              <div>
                <span class="panel-title">语种占比</span>
                <span class="panel-sub">各目标语种文案分布</span>
              </div>
              <el-tag type="success" effect="plain" class="panel-tag">{{ languages.length }} 种语言</el-tag>
            </div>
          </template>

          <div v-if="totalCopies > 0">
            <div class="chart-wrap chart-wrap--pie">
              <v-chart
                :option="pieOption"
                autoresize
                class="echarts"
                not-merge
              />
            </div>

            <!-- Element Plus 内置 el-progress 辅助明细 -->
            <div class="progress-list">
              <div v-for="(item, idx) in languages" :key="item.language" class="progress-row">
                <div class="progress-top">
                  <span class="progress-dot" :style="{ background: PIE_COLORS[idx % 7] }" />
                  <span class="progress-name">{{ item.language }}</span>
                  <span class="progress-count">{{ item.count }} 条</span>
                </div>
                <el-progress
                  :percentage="Math.round((item.count / totalCopies) * 100)"
                  :stroke-width="8"
                  :color="PIE_COLORS[idx % 7]"
                  :show-text="false"
                  class="progress-bar"
                />
              </div>
            </div>
          </div>
          <EmptyHint v-else text="暂无数据，生成文案后自动统计" :size="64" />
        </el-card>
      </el-col>
    </el-row>

    <!-- 快捷入口 -->
    <el-card shadow="hover" class="panel quick-panel">
      <template #header>
        <span class="panel-title">快捷入口</span>
      </template>
      <el-row :gutter="14">
        <el-col :xs="24" :sm="8" v-for="item in quickActions" :key="item.path">
          <router-link :to="item.path" class="quick-card" :class="item.tone">
            <span class="quick-icon" :class="item.tone">
              <el-icon><component :is="item.icon" /></el-icon>
            </span>
            <div class="quick-text">
              <span class="quick-title">{{ item.title }}</span>
              <span class="quick-desc">{{ item.desc }}</span>
            </div>
            <el-icon class="quick-arrow"><ArrowRight /></el-icon>
          </router-link>
        </el-col>
      </el-row>
    </el-card>
  </div>
</template>

<style scoped>
.dashboard {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.dash-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}

.dash-title {
  margin: 0 0 6px;
  font-size: 24px;
  font-weight: 650;
  color: var(--text-primary);
}

.dash-sub {
  margin: 0;
  font-size: 13px;
  color: var(--text-secondary);
}

.dash-actions {
  display: flex;
  gap: 10px;
}

/* ---------- Stat Card ---------- */
.stat-card {
  margin-bottom: 0;
  height: 100%;
  border-radius: var(--radius-lg) !important;
  border: 1px solid var(--stroke) !important;
  background: var(--panel);
}

.stat-card :deep(.el-card__header) {
  padding: 14px 18px 10px;
  border-bottom: none;
}

.stat-card :deep(.el-card__body) {
  padding: 0 18px 18px;
}

.stat-card.brand {
  background:
    radial-gradient(120% 120% at 100% 0%, rgba(122, 175, 96, 0.14), transparent 55%),
    var(--panel);
}

.stat-card.green {
  background:
    radial-gradient(120% 120% at 100% 0%, rgba(61, 220, 151, 0.14), transparent 55%),
    var(--panel);
}

.stat-card.orange {
  background:
    radial-gradient(120% 120% at 100% 0%, rgba(255, 122, 24, 0.14), transparent 55%),
    var(--panel);
}

.stat-card.blue {
  background:
    radial-gradient(120% 120% at 100% 0%, rgba(59, 130, 246, 0.14), transparent 55%),
    var(--panel);
}

.stat-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.stat-label {
  font-size: 13px;
  color: var(--text-regular);
}

.stat-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: 9px;
  font-size: 16px;
}

.stat-icon.brand { background: var(--primary-soft); color: var(--primary); }
.stat-icon.green { background: rgba(61, 220, 151, 0.14); color: #3ddc97; }
.stat-icon.orange { background: rgba(255, 122, 24, 0.14); color: #ff7a18; }
.stat-icon.blue { background: rgba(59, 130, 246, 0.14); color: #3b82f6; }

.stat-value {
  font-size: 30px;
  font-weight: 650;
  letter-spacing: -0.03em;
  color: var(--text-primary);
  font-variant-numeric: tabular-nums;
}

.stat-caption {
  margin-top: 4px;
  font-size: 12px;
  color: var(--text-secondary);
}

/* ---------- Panel ---------- */
.panel {
  border-radius: var(--radius-lg) !important;
  border: 1px solid var(--stroke) !important;
}

.panel :deep(.el-card__header) {
  padding: 14px 18px 12px;
}

.panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
}

.panel-title {
  font-size: 15px;
  font-weight: 600;
  color: var(--text-primary);
}

.panel-sub {
  margin-left: 8px;
  font-size: 12px;
  color: var(--text-secondary);
}

.panel-tag {
  font-size: 11px;
  padding: 4px 10px;
}

/* ---------- Chart Wrapper ---------- */
.chart-wrap {
  width: 100%;
}

.chart-wrap--trend {
  height: 280px;
}

.chart-wrap--pie {
  height: 220px;
}

.echarts {
  width: 100%;
  height: 100%;
}

/* ---------- Progress List ---------- */
.progress-list {
  display: flex;
  flex-direction: column;
  gap: 14px;
  margin-top: 4px;
}

.progress-row {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.progress-top {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--text-secondary);
}

.progress-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;
}

.progress-name {
  color: var(--text-primary);
  font-size: 13px;
}

.progress-count {
  margin-left: auto;
  color: var(--text-secondary);
  font-variant-numeric: tabular-nums;
}

.progress-bar :deep(.el-progress-bar__outer) {
  border-radius: 999px;
}

/* ---------- Quick Card ---------- */
.quick-panel {
  margin-bottom: 8px;
}

.quick-card {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 16px;
  border-radius: var(--radius-md);
  border: 1px solid var(--stroke);
  background-color: var(--panel-soft);
  transition:
    border-color 0.2s ease,
    transform 0.2s ease,
    background-color 0.2s ease;
  text-decoration: none;
  color: inherit;
  margin-bottom: 14px;
}

.quick-card:hover {
  border-color: rgba(90, 161, 90, 0.45);
  background-color: var(--panel-hover);
  transform: translateY(-2px);
}

.quick-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 38px;
  height: 38px;
  border-radius: 10px;
  font-size: 18px;
  flex-shrink: 0;
}

.quick-icon.brand { background: var(--primary-soft); color: var(--primary); }
.quick-icon.green { background: rgba(61, 220, 151, 0.14); color: #3ddc97; }
.quick-icon.orange { background: rgba(255, 122, 24, 0.14); color: #ff7a18; }

.quick-text {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
  flex: 1;
}

.quick-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-primary);
}

.quick-desc {
  font-size: 12px;
  color: var(--text-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.quick-arrow {
  color: var(--text-secondary);
  font-size: 14px;
}

/* ---------- Responsive ---------- */
@media (max-width: 900px) {
  .panel-sub {
    display: none;
  }

  .chart-wrap--trend,
  .chart-wrap--pie {
    height: 240px;
  }
}
</style>
