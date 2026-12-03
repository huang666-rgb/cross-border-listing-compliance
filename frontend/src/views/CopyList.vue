﻿﻿﻿﻿﻿<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { ArrowDown, CopyDocument, Delete, Download, Search, View } from '@element-plus/icons-vue'
import * as XLSX from 'xlsx'
import { deleteCopy, fetchCopies, updateCopyStatus, type CopyRecord } from '@/api/copies'
import EmptyHint from '@/components/EmptyHint.vue'
import { useUserStore } from '@/stores/user'

const userStore = useUserStore()

const copies = ref<CopyRecord[]>([])
const keyword = ref('')

const PAGE_SIZE = 8
const page = ref(1)

/** 只匹配表格上可见的列：商品、语种、平台、类型 */
const filteredCopies = computed(() => {
  const text = keyword.value.trim().toLowerCase()
  if (!text) return copies.value
  return copies.value.filter((row) =>
    [row.productName, row.language, row.platform, row.copyType]
      .filter(Boolean)
      .some((field) => field.toLowerCase().includes(text)),
  )
})

const pagedCopies = computed(() => {
  const start = (page.value - 1) * PAGE_SIZE
  return filteredCopies.value.slice(start, start + PAGE_SIZE)
})

watch(keyword, () => {
  page.value = 1
})

watch(
  () => filteredCopies.value.length,
  (length) => {
    const maxPage = Math.max(1, Math.ceil(length / PAGE_SIZE))
    if (page.value > maxPage) page.value = maxPage
  },
)
const loading = ref(false)
const adoptingId = ref(0)
const dialogVisible = ref(false)
const currentCopy = ref<CopyRecord | null>(null)

const STATUS_LABELS = {
  adopted: '已采用',
  draft: '草稿',
} as const

function statusLabel(status: CopyRecord['status']) {
  return STATUS_LABELS[status] ?? '草稿'
}

function scoreColor(score: number) {
  if (score >= 90) return '#3ddc97'
  if (score >= 80) return '#5aa15a'
  if (score >= 70) return '#f5b74f'
  return '#ff7a18'
}

function formatTime(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  const pad = (input: number) => String(input).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function buildTarget(row: CopyRecord) {
  const parts: string[] = []
  if (row.titleTarget.trim()) parts.push(`Title: ${row.titleTarget}`)
  if (row.bulletsTarget.length > 0) {
    parts.push(row.bulletsTarget.map((bullet, index) => `${index + 1}. ${bullet}`).join('\n'))
  }
  if (row.descriptionTarget.trim()) parts.push(row.descriptionTarget)
  return parts.join('\n\n') || '暂无内容'
}

function buildChinese(row: CopyRecord) {
  const parts: string[] = []
  if (row.titleZh.trim()) parts.push(`标题：${row.titleZh}`)
  if (row.bulletsZh.length > 0) {
    parts.push(row.bulletsZh.map((bullet, index) => `${index + 1}. ${bullet}`).join('\n'))
  }
  if (row.descriptionZh.trim()) parts.push(row.descriptionZh)
  return parts.join('\n\n') || '暂无内容'
}

async function loadCopies() {
  loading.value = true
  try {
    copies.value = await fetchCopies(userStore.userId)
  } catch {
    ElMessage.error('读取文案失败，请确认后端 3000 端口服务已启动')
  } finally {
    loading.value = false
  }
}

function handleView(row: CopyRecord) {
  currentCopy.value = row
  dialogVisible.value = true
}

async function handleCopy(row: CopyRecord) {
  try {
    await navigator.clipboard.writeText(buildTarget(row))
    ElMessage.success(`${row.language}文案已复制`)
  } catch {
    ElMessage.warning('复制失败，请手动复制')
  }
}

function handleExport(row: CopyRecord) {
  const content = [
    `商品：${row.productName}`,
    `平台：${row.platform} · ${row.copyType} · ${row.language}`,
    `关键词：${row.keywords.join(', ') || '无'}`,
    '',
    `【${row.language}交付】`,
    buildTarget(row),
    '',
    '【中文参考】',
    buildChinese(row),
  ].join('\n')

  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `${row.productName}-${row.platform}-${row.copyType}.txt`
  link.click()
  URL.revokeObjectURL(url)
}

/** 导出当前账号的全部文案为 xlsx，纯前端生成，不依赖商品导出接口 */
function handleExportAll() {
  const headers = ['商品', '语种', '平台', '类型', '标题', '五点卖点', '详情', '分数', '状态', '时间']
  const rows = copies.value.map((row) => [
    row.productName,
    row.language,
    row.platform,
    row.copyType,
    row.titleTarget,
    row.bulletsTarget.join('；'),
    row.descriptionTarget,
    row.score,
    statusLabel(row.status),
    formatTime(row.createdAt),
  ])

  const worksheet = XLSX.utils.aoa_to_sheet([headers, ...rows])
  worksheet['!cols'] = [
    { wch: 22 },
    { wch: 10 },
    { wch: 12 },
    { wch: 14 },
    { wch: 40 },
    { wch: 50 },
    { wch: 60 },
    { wch: 8 },
    { wch: 10 },
    { wch: 18 },
  ]

  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, worksheet, '文案清单')

  const now = new Date()
  const pad = (value: number) => String(value).padStart(2, '0')
  XLSX.writeFile(
    workbook,
    `文案清单_${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}.xlsx`,
  )

  ElMessage.success(
    copies.value.length === 0 ? '当前无文案可导出，已下载空表头' : '文案清单已开始下载',
  )
}

async function handleDelete(row: CopyRecord) {
  try {
    await ElMessageBox.confirm(
      `确认删除「${row.productName} · ${row.copyType}」这条文案？删除后不可恢复。`,
      '删除文案',
      { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消' },
    )
  } catch {
    return
  }

  try {
    await deleteCopy(row.id)
    copies.value = copies.value.filter((item) => item.id !== row.id)
    if (currentCopy.value?.id === row.id) {
      dialogVisible.value = false
    }
    ElMessage.success('文案已删除')
  } catch {
    ElMessage.error('删除失败，请稍后重试')
  }
}

async function handleAdopt(row: CopyRecord) {
  if (row.status === 'adopted') return

  adoptingId.value = row.id
  try {
    const updated = await updateCopyStatus(row.id, 'adopted')
    row.status = updated.status
    if (currentCopy.value?.id === row.id) {
      currentCopy.value.status = updated.status
    }
    ElMessage.success('已设为采用')
  } catch {
    ElMessage.error('设为采用失败，请稍后重试')
  } finally {
    adoptingId.value = 0
  }
}

function handleMore(command: string, row: CopyRecord) {
  if (command === 'export') {
    handleExport(row)
  } else if (command === 'delete') {
    handleDelete(row)
  }
}

onMounted(loadCopies)
</script>

<template>
  <div>
    <div class="page-header">
      <div class="title-group">
        <h2 class="page-title">我的文案</h2>
        <span class="page-count">共 {{ filteredCopies.length }} 条</span>
      </div>
      <el-button :icon="Download" @click="handleExportAll">导出文案</el-button>
    </div>

    <div class="search-bar">
      <el-input
        v-model="keyword"
        :prefix-icon="Search"
        placeholder="搜索商品、语种、平台、类型"
        clearable
      />
    </div>

    <el-card shadow="never" class="table-card" :body-style="{ padding: '0' }" v-loading="loading">
      <EmptyHint
        v-if="filteredCopies.length === 0 && !loading"
        :text="keyword ? '没有匹配的文案，换个关键词试试' : '还没有文案，去「AI 文案台」生成第一条'"
      />
      <el-table v-else :data="pagedCopies" style="width: 100%" row-key="id">
        <el-table-column prop="productName" label="商品" min-width="180" />
        <el-table-column prop="language" label="语种" width="70" />
        <el-table-column prop="platform" label="平台" width="90" />
        <el-table-column prop="copyType" label="类型" width="100" />
        <el-table-column label="分数" width="140">
          <template #default="{ row }">
            <div class="score-cell">
              <el-progress
                :percentage="row.score"
                :stroke-width="4"
                :show-text="false"
                :color="scoreColor(row.score)"
                class="score-bar"
              />
              <span class="score-text" :style="{ color: scoreColor(row.score) }">
                {{ row.score }} 分
              </span>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="状态" width="100">
          <template #default="{ row }">
            <button
              v-if="row.status === 'draft'"
              type="button"
              class="status-pill status-draft status-clickable"
              :disabled="adoptingId === row.id"
              title="点击设为采用"
              @click="handleAdopt(row)"
            >
              {{ adoptingId === row.id ? '处理中' : '草稿' }}
            </button>
            <span v-else class="status-pill" :class="`status-${row.status}`">
              {{ statusLabel(row.status) }}
            </span>
          </template>
        </el-table-column>
        <el-table-column label="时间" width="150">
          <template #default="{ row }">{{ formatTime(row.createdAt) }}</template>
        </el-table-column>
        <el-table-column label="操作" width="180">
          <template #default="{ row }">
            <div class="row-actions">
              <el-button link type="primary" :icon="View" @click="handleView(row)">
                查看
              </el-button>
              <el-button link type="primary" :icon="CopyDocument" @click="handleCopy(row)">
                复制
              </el-button>
              <el-dropdown trigger="click" @command="handleMore($event, row)">
                <span class="more-link">
                  更多
                  <el-icon class="more-icon"><ArrowDown /></el-icon>
                </span>
                <template #dropdown>
                  <el-dropdown-menu>
                    <el-dropdown-item command="export" :icon="Download">
                      导出文案
                    </el-dropdown-item>
                    <el-dropdown-item command="delete" :icon="Delete" divided>
                      删除文案
                    </el-dropdown-item>
                  </el-dropdown-menu>
                </template>
              </el-dropdown>
            </div>
          </template>
        </el-table-column>
      </el-table>

      <div v-if="filteredCopies.length > PAGE_SIZE" class="pager">
        <el-pagination
          v-model:current-page="page"
          :page-size="PAGE_SIZE"
          :total="filteredCopies.length"
          layout="total, prev, pager, next"
          background
        />
      </div>
    </el-card>

    <el-dialog v-model="dialogVisible" title="文案详情" width="620px" class="detail-dialog">
      <template v-if="currentCopy">
        <div class="detail-meta">
          <span class="meta-chip">{{ currentCopy.language }}</span>
          <span class="meta-chip">{{ currentCopy.platform }}</span>
          <span class="meta-chip">{{ currentCopy.copyType }}</span>
          <span class="status-pill" :class="`status-${currentCopy.status}`">
            {{ statusLabel(currentCopy.status) }}
          </span>
          <span class="detail-time">{{ formatTime(currentCopy.createdAt) }}</span>
        </div>

        <div v-if="currentCopy.keywords.length > 0" class="detail-keywords">
          <span class="keyword-label">关键词</span>
          <span v-for="keyword in currentCopy.keywords" :key="keyword" class="keyword-chip">
            {{ keyword }}
          </span>
        </div>

        <div class="detail-section">
          <div class="section-title">{{ currentCopy.language }}交付</div>
          <div class="detail-content">{{ buildTarget(currentCopy) }}</div>
        </div>

        <div class="detail-section">
          <div class="section-title">中文参考</div>
          <div class="detail-content">{{ buildChinese(currentCopy) }}</div>
        </div>
      </template>
      <template #footer>
        <el-button @click="dialogVisible = false">关闭</el-button>
        <el-button :icon="Download" @click="currentCopy && handleExport(currentCopy)">
          导出文案
        </el-button>
        <el-button type="primary" :icon="CopyDocument" @click="currentCopy && handleCopy(currentCopy)">
          复制{{ currentCopy?.language ?? '' }}
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.page-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 16px;
}

.title-group {
  display: flex;
  align-items: baseline;
  gap: 10px;
}

.page-header .page-title {
  margin-bottom: 0;
}

.page-count {
  font-size: 13px;
  color: var(--text-secondary);
}

.search-bar {
  max-width: 360px;
  margin-bottom: 16px;
}

.pager {
  display: flex;
  justify-content: flex-end;
  padding: 12px 16px;
}

.table-card {
  border: 1px solid var(--stroke);
  border-radius: var(--radius-lg);
  box-shadow: none;
  min-height: 120px;
}

.table-card :deep(.el-table) {
  --el-table-border-color: var(--stroke);
  --el-table-header-bg-color: var(--panel-soft);
  --el-table-row-hover-bg-color: var(--panel-hover);
  font-size: 13px;
}

.table-card :deep(.el-table th.el-table__cell) {
  height: 44px;
  padding: 0 16px;
  background-color: var(--panel-soft);
  font-weight: 600;
  color: var(--text-secondary);
}

.table-card :deep(.el-table td.el-table__cell) {
  padding: 12px 16px;
  color: var(--text-regular);
}

.table-card :deep(.el-table__fixed-right) {
  box-shadow: -1px 0 0 var(--stroke);
}

.score-cell {
  display: flex;
  align-items: center;
  gap: 10px;
}

.score-bar {
  flex: 1;
  min-width: 0;
}

.score-text {
  width: 44px;
  font-size: 12px;
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.status-pill {
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 8px;
  border: 1px solid transparent;
  border-radius: 4px;
  font-size: 12px;
  font-family: inherit;
  line-height: 1;
  white-space: nowrap;
  flex-shrink: 0;
}

.status-clickable {
  cursor: pointer;
  transition: border-color 0.2s, color 0.2s, background-color 0.2s;
}

.status-clickable:hover {
  border-color: rgba(90, 161, 90, 0.5);
  background-color: var(--primary-soft);
  color: var(--primary);
}

.status-clickable:disabled {
  cursor: wait;
}

.status-adopted {
  border-color: rgba(61, 220, 151, 0.35);
  background-color: rgba(61, 220, 151, 0.12);
  color: var(--green);
}

.status-draft {
  border-color: var(--stroke);
  background-color: var(--chip-bg);
  color: var(--text-secondary);
}

.row-actions {
  display: flex;
  align-items: center;
  gap: 14px;
}

.row-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}

.row-actions :deep(.el-button) {
  height: auto;
  padding: 0;
  font-size: 13px;
}

.more-link {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  font-size: 13px;
  color: var(--text-regular);
  cursor: pointer;
}

.more-link:hover {
  color: var(--primary);
}

.more-icon {
  font-size: 12px;
}

.detail-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
}

.meta-chip {
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 8px;
  border: 1px solid var(--stroke);
  border-radius: 999px;
  background-color: var(--chip-bg);
  font-size: 12px;
  color: var(--text-regular);
}

.detail-time {
  margin-left: auto;
  font-size: 12px;
  color: var(--text-secondary);
}

.detail-keywords {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-bottom: 14px;
}

.keyword-label {
  font-size: 12px;
  color: var(--text-secondary);
}

.keyword-chip {
  height: 22px;
  padding: 0 8px;
  border: 1px solid rgba(90, 161, 90, 0.3);
  border-radius: 999px;
  background-color: var(--primary-soft);
  font-size: 12px;
  line-height: 22px;
  color: var(--primary);
}

.detail-section {
  margin-bottom: 12px;
}

.section-title {
  margin-bottom: 6px;
  font-size: 13px;
  font-weight: 600;
  color: var(--text-primary);
}

.detail-content {
  max-height: 240px;
  overflow-y: auto;
  padding: 14px 16px;
  border: 1px solid var(--stroke);
  border-radius: var(--radius-md);
  background-color: var(--panel-soft);
  font-size: 13px;
  line-height: 1.8;
  color: var(--text-primary);
  white-space: pre-wrap;
}

.detail-content + .detail-content {
  margin-top: 8px;
}
</style>
