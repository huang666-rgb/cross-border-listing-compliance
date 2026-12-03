﻿﻿﻿﻿﻿﻿﻿<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { ArrowDown, Delete, Download, Edit, Search, Upload } from '@element-plus/icons-vue'
import axios from 'axios'
import {
  createProduct,
  deleteProduct,
  downloadProductTemplate,
  fetchProducts,
  importProducts,
  previewProducts,
  updateProduct,
  type ImportPreviewResult,
  type ProductInput,
  type ProductRecord,
} from '@/api/products'
import { downloadXlsx } from '@/utils/xlsx'
import EmptyHint from '@/components/EmptyHint.vue'
import {
  buildCategoryCascaderOptions,
  inferCategoryGroup,
} from '@/constants/category'
import { useUserStore } from '@/stores/user'

const router = useRouter()
const userStore = useUserStore()

const products = ref<ProductRecord[]>([])
const total = ref(0)
const keyword = ref('')

const PAGE_SIZE = 8
const page = ref(1)

/** 按商品名、品类、品牌、材质、认证、适配车型、卖点做模糊匹配 */
const filteredProducts = computed(() => {
  const text = keyword.value.trim().toLowerCase()
  if (!text) return products.value
  return products.value.filter((row) =>
    [row.name, row.category, row.brand, row.material, row.cert, row.fitment, ...row.sellingPoints]
      .filter(Boolean)
      .some((field) => field.toLowerCase().includes(text)),
  )
})

const pagedProducts = computed(() => {
  const start = (page.value - 1) * PAGE_SIZE
  return filteredProducts.value.slice(start, start + PAGE_SIZE)
})

watch(keyword, () => {
  page.value = 1
})

watch(
  () => filteredProducts.value.length,
  (length) => {
    const maxPage = Math.max(1, Math.ceil(length / PAGE_SIZE))
    if (page.value > maxPage) page.value = maxPage
  },
)
const loading = ref(false)
const importing = ref(false)
const loadError = ref('')
const fileInputRef = ref<HTMLInputElement | null>(null)

const dialogVisible = ref(false)
const editingId = ref<number | null>(null)
const submitting = ref(false)

const pendingFile = ref<File | null>(null)
const previewVisible = ref(false)
const previewLoading = ref(false)
const previewResult = ref<ImportPreviewResult | null>(null)

const DEFAULT_CATEGORY = '水箱护网'

const form = reactive({
  name: '',
  category: DEFAULT_CATEGORY,
  brand: '',
  material: '',
  sellingPointsText: '',
  fitment: '',
  cert: '',
})

/** 级联选择器的两级路径：[一级分类, 二级品类] */
const categoryPath = computed(() =>
  form.category ? [inferCategoryGroup(form.category), form.category] : [],
)

/** 历史数据或自定义品类不在预设列表时临时追加，保证级联回显不空白 */
const categoryCascaderOptions = computed(() =>
  buildCategoryCascaderOptions(inferCategoryGroup(form.category), form.category),
)

function handleCategoryChange(value: unknown) {
  if (!Array.isArray(value)) return
  form.category = String(value[1] ?? '')
}

async function loadProducts() {
  loading.value = true
  loadError.value = ''
  try {
    // 前端做搜索与分页，这里一次性取全量（后端上限 100）
    const result = await fetchProducts(userStore.userId, 1, 100)
    products.value = result.list
    total.value = result.total
  } catch {
    loadError.value = '商品加载失败，请确认后端已启动（http://localhost:3000）'
  } finally {
    loading.value = false
  }
}

onMounted(loadProducts)

function resetForm() {
  Object.assign(form, {
    name: '',
    category: DEFAULT_CATEGORY,
    brand: '',
    material: '',
    sellingPointsText: '',
    fitment: '',
    cert: '',
  })
}

function openCreate() {
  editingId.value = null
  resetForm()
  dialogVisible.value = true
}

function openEdit(row: ProductRecord) {
  editingId.value = row.id
  Object.assign(form, {
    name: row.name,
    category: row.category || DEFAULT_CATEGORY,
    brand: row.brand,
    material: row.material,
    sellingPointsText: row.sellingPoints.join(';'),
    fitment: row.fitment,
    cert: row.cert,
  })
  dialogVisible.value = true
}

function resolveErrorMessage(error: unknown) {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as { message?: string | string[] } | undefined
    if (Array.isArray(data?.message)) return data.message.join('；')
    if (data?.message) return data.message
    return '无法连接后端，请确认 3000 端口服务已启动'
  }
  return '操作失败，请稍后重试'
}

function parseSellingPointsInput(): string[] | null {
  const points = form.sellingPointsText
    .split(/[;；,，、]/)
    .map((item) => item.trim())
    .filter((item) => item !== '')

  if (points.length < 3 || points.length > 5) {
    ElMessage.warning('卖点需要 3~5 条，用分号分隔')
    return null
  }
  return points
}

async function submitForm() {
  if (!form.name.trim()) {
    ElMessage.warning('商品名不能为空')
    return
  }

  const sellingPoints = parseSellingPointsInput()
  if (sellingPoints === null) return

  const payload: ProductInput = {
    name: form.name.trim(),
    category: form.category,
    brand: form.brand.trim(),
    material: form.material.trim(),
    sellingPoints,
    fitment: form.fitment.trim(),
    cert: form.cert.trim(),
  }

  submitting.value = true
  try {
    if (editingId.value === null) {
      await createProduct(userStore.userId, payload)
      ElMessage.success('商品已创建')
    } else {
      await updateProduct(editingId.value, payload)
      ElMessage.success('商品已更新')
    }
    dialogVisible.value = false
    await loadProducts()
  } catch (error) {
    ElMessage.error(resolveErrorMessage(error))
  } finally {
    submitting.value = false
  }
}

async function handleDownloadTemplate() {
  try {
    const blob = await downloadProductTemplate()
    downloadXlsx(blob, '商品导入模板.xlsx')
    ElMessage.success('导入模板已开始下载')
  } catch (error) {
    ElMessage.error(resolveErrorMessage(error))
  }
}

function triggerImport() {
  fileInputRef.value?.click()
}

async function handleFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return

  if (!file.name.toLowerCase().endsWith('.xlsx')) {
    ElMessage.warning('请选择 .xlsx 格式的文件')
    return
  }

  pendingFile.value = file
  previewResult.value = null
  previewVisible.value = true
  previewLoading.value = true

  try {
    previewResult.value = await previewProducts(file)
  } catch (error) {
    previewVisible.value = false
    ElMessage.error(resolveErrorMessage(error))
  } finally {
    previewLoading.value = false
  }
}

async function confirmImport() {
  const file = pendingFile.value
  if (!file) return

  importing.value = true
  try {
    const result = await importProducts(file, userStore.userId)
    ElMessage.success(`成功导入 ${result.ok} 条，失败 ${result.failed} 条`)
    previewVisible.value = false
    await loadProducts()
  } catch (error) {
    ElMessage.error(resolveErrorMessage(error))
  } finally {
    importing.value = false
  }
}

function goGenerate(row: ProductRecord) {
  router.push({ path: '/ai', query: { productId: String(row.id), name: row.name } })
}

function handleMore(command: string, row: ProductRecord) {
  if (command === 'edit') {
    openEdit(row)
  } else if (command === 'delete') {
    handleDelete(row)
  }
}

async function handleDelete(row: ProductRecord) {
  try {
    await ElMessageBox.confirm(
      `确认删除「${row.name}」？商品删除后不可恢复，已生成的文案会保留。`,
      '删除商品',
      { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消' },
    )
  } catch {
    return
  }

  try {
    await deleteProduct(row.id)
    products.value = products.value.filter((item) => item.id !== row.id)
    total.value = Math.max(0, total.value - 1)
    ElMessage.success('商品已删除')
  } catch (error) {
    ElMessage.error(resolveErrorMessage(error))
  }
}
</script>

<template>
  <div>
    <div class="toolbar">
      <div class="title-group">
        <h2 class="page-title">商品管理</h2>
        <span class="page-count">共 {{ filteredProducts.length }} 条</span>
      </div>
      <div class="toolbar-actions">
        <el-button :icon="Download" @click="handleDownloadTemplate">下载导入模板</el-button>
        <el-button :icon="Upload" :loading="importing" @click="triggerImport">导入商品</el-button>
        <el-button type="primary" @click="openCreate">新增商品</el-button>
        <input
          ref="fileInputRef"
          class="file-input"
          type="file"
          accept=".xlsx"
          @change="handleFileChange"
        />
      </div>
    </div>

    <div class="search-bar">
      <el-input
        v-model="keyword"
        :prefix-icon="Search"
        placeholder="搜索商品名、品牌、品类、适配车型"
        clearable
      />
    </div>

    <el-alert
      v-if="loadError"
      :title="loadError"
      type="error"
      show-icon
      :closable="false"
      class="load-error"
    >
      <el-button link type="primary" @click="loadProducts">重新加载</el-button>
    </el-alert>

    <el-card shadow="never" class="table-card" :body-style="{ padding: '0' }">
      <el-table v-loading="loading" :data="pagedProducts" style="width: 100%">
        <el-table-column prop="name" label="商品名" min-width="200" />
        <el-table-column prop="category" label="品类" width="100" />
        <el-table-column prop="brand" label="品牌" width="110" />
        <el-table-column label="适配车型" min-width="180">
          <template #default="{ row }">
            <span class="cell-muted">{{ row.fitment || '未填写' }}</span>
          </template>
        </el-table-column>
        <el-table-column label="卖点" min-width="240">
          <template #default="{ row }">
            <div v-if="row.sellingPoints.length" class="point-list">
              <el-tag
                v-for="point in row.sellingPoints"
                :key="point"
                size="small"
                effect="plain"
                type="success"
              >
                {{ point }}
              </el-tag>
            </div>
            <span v-else class="cell-muted">未填写</span>
          </template>
        </el-table-column>
        <el-table-column prop="material" label="材质" min-width="140" />
        <el-table-column prop="cert" label="认证" width="110" />
        <el-table-column label="操作" width="180" fixed="right">
          <template #default="{ row }">
            <el-button type="primary" link @click="goGenerate(row)">生成文案</el-button>
            <el-dropdown trigger="click" @command="handleMore($event, row)">
              <el-button link>
                更多
                <el-icon class="el-icon--right"><ArrowDown /></el-icon>
              </el-button>
              <template #dropdown>
                <el-dropdown-menu>
                  <el-dropdown-item command="edit" :icon="Edit">编辑</el-dropdown-item>
                  <el-dropdown-item command="delete" :icon="Delete">删除</el-dropdown-item>
                </el-dropdown-menu>
              </template>
            </el-dropdown>
          </template>
        </el-table-column>

        <template #empty>
          <div class="empty-state">
            <span>暂无商品数据</span>
            <el-button link type="primary" @click="loadProducts">重新加载</el-button>
          </div>
        </template>
      </el-table>

      <div v-if="filteredProducts.length > PAGE_SIZE" class="pager">
        <el-pagination
          v-model:current-page="page"
          :page-size="PAGE_SIZE"
          :total="filteredProducts.length"
          layout="total, prev, pager, next"
          background
        />
      </div>
    </el-card>

    <el-dialog v-model="previewVisible" title="导入预校验" width="760px">
      <div v-loading="previewLoading" class="preview-body">
        <div v-if="previewResult" class="preview-summary">
          共 {{ previewResult.total }} 行，可导入
          <span class="preview-ok">{{ previewResult.validCount }}</span> 行，有问题
          <span class="preview-bad">{{ previewResult.invalidCount }}</span> 行
        </div>

        <el-table
          v-if="previewResult && previewResult.rows.length > 0"
          :data="previewResult.rows"
          size="small"
          max-height="360"
        >
          <el-table-column prop="row" label="行号" width="70" />
          <el-table-column prop="name" label="商品名" min-width="170" />
          <el-table-column prop="category" label="品类" width="90" />
          <el-table-column prop="brand" label="品牌" width="90" />
          <el-table-column label="校验结果" min-width="240">
            <template #default="{ row }">
              <span v-if="row.valid" class="preview-ok">可导入</span>
              <span v-else class="preview-bad">{{ row.reason }}</span>
            </template>
          </el-table-column>
        </el-table>

        <EmptyHint
          v-else-if="!previewLoading"
          text="没有读取到数据，请确认使用的是下载的导入模板"
        />
      </div>

      <template #footer>
        <el-button @click="previewVisible = false">取消</el-button>
        <el-button
          type="primary"
          :loading="importing"
          :disabled="previewLoading || !previewResult || previewResult.validCount === 0"
          @click="confirmImport"
        >
          确认导入 {{ previewResult ? previewResult.validCount : 0 }} 条
        </el-button>
      </template>
    </el-dialog>

    <el-dialog
      v-model="dialogVisible"
      :title="editingId === null ? '新增商品' : '编辑商品'"
      width="640px"
    >
      <el-form :model="form" label-width="90px">
        <el-row :gutter="16">
          <el-col :span="12">
            <el-form-item label="商品名" required>
              <el-input v-model="form.name" placeholder="如：CB650R 后货架" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="品类">
              <el-cascader
                :model-value="categoryPath"
                :options="categoryCascaderOptions"
                :props="{ expandTrigger: 'hover' }"
                :show-all-levels="false"
                placeholder="请选择商品品类"
                style="width: 100%"
                @change="handleCategoryChange"
              />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="品牌">
              <el-input v-model="form.brand" placeholder="如：隆鑫" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="材质">
              <el-input v-model="form.material" placeholder="如：6061-T6铝合金" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="适配车型">
              <el-input v-model="form.fitment" placeholder="如：CB650R;CBR650R 2019-2023" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="认证">
              <el-input v-model="form.cert" placeholder="如：ECE 22.06，无则留空" />
            </el-form-item>
          </el-col>
          <el-col :span="24">
            <el-form-item label="卖点">
              <el-input
                v-model="form.sellingPointsText"
                type="textarea"
                :rows="3"
                placeholder="3~5 条，用分号分隔，如：免切割快拆;承重15kg;磨砂黑"
              />
            </el-form-item>
          </el-col>
        </el-row>
      </el-form>

      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitForm">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.title-group {
  display: flex;
  align-items: baseline;
  gap: 10px;
}

.title-group .page-title {
  margin-bottom: 0;
}

.page-count {
  font-size: 13px;
  color: var(--text-secondary);
}

.toolbar-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.file-input {
  display: none;
}

.load-error {
  margin-bottom: 12px;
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

.status-pill {
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 8px;
  border: 1px solid transparent;
  border-radius: 4px;
  font-size: 12px;
  line-height: 1;
  white-space: nowrap;
}

.status-online {
  border-color: rgba(61, 220, 151, 0.35);
  background-color: rgba(61, 220, 151, 0.12);
  color: var(--green);
}

.status-draft {
  border-color: var(--stroke);
  background-color: var(--chip-bg);
  color: var(--text-secondary);
}

.preview-body {
  min-height: 120px;
}

.preview-summary {
  margin-bottom: 12px;
  font-size: 13px;
  color: var(--text-secondary);
}

.preview-ok {
  color: var(--green);
}

.preview-bad {
  color: #e05252;
}

.cell-muted {
  color: var(--text-secondary);
}

.point-list {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.empty-state {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 24px 0;
  color: var(--text-secondary);
}
</style>
