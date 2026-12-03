<script setup lang="ts">
import { computed, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { checkCopy, type CheckCopyResult, type ComplianceIssue } from '@/api/compliance'
import {
  buildCategoryCascaderOptions,
  inferCategoryGroup,
} from '@/constants/category'
import type { Platform } from '@/types/copy'

const platforms: Platform[] = ['亚马逊', 'Temu', 'TikTok']
const DEFAULT_CATEGORY = '水箱护网'

const form = ref({
  platform: '亚马逊' as Platform,
  category: DEFAULT_CATEGORY,
  brand: '',
  pieceCount: undefined as number | undefined,
  title: '',
  highlight: '',
  bullets: '',
  description: '',
  backendTerms: '',
  certs: '',
  keywords: '',
})

/** 级联选择器的两级路径：[一级分类, 二级品类] */
const categoryPath = computed(() =>
  form.value.category ? [inferCategoryGroup(form.value.category), form.value.category] : [],
)

/** 历史数据或自定义品类不在预设列表时临时追加，保证级联回显不空白 */
const categoryCascaderOptions = computed(() =>
  buildCategoryCascaderOptions(
    inferCategoryGroup(form.value.category),
    form.value.category,
  ),
)

function handleCategoryChange(value: unknown) {
  if (!Array.isArray(value)) return
  form.value.category = String(value[1] ?? '')
}

const result = ref<CheckCopyResult | null>(null)
const loading = ref(false)

const errors = computed(() => result.value?.issues.filter((item) => item.level === 'error') ?? [])
const warnings = computed(() => result.value?.issues.filter((item) => item.level === 'warning') ?? [])
const passes = computed(() => result.value?.issues.filter((item) => item.level === 'pass') ?? [])

const levelColor: Record<ComplianceIssue['level'], string> = {
  error: 'danger',
  warning: 'warning',
  pass: 'success',
}
const levelTag: Record<ComplianceIssue['level'], string> = {
  error: '必须修复',
  warning: '建议确认',
  pass: '通过',
}

async function runCheck() {
  if (!form.value.title.trim() && !form.value.description.trim()) {
    ElMessage.warning('请至少填写标题或详情')
    return
  }
  loading.value = true
  try {
    result.value = await checkCopy({
      platform: form.value.platform,
      category: form.value.category || undefined,
      brand: form.value.brand || undefined,
      pieceCount: form.value.pieceCount,
      title: form.value.title,
      highlight: form.value.highlight,
      bullets: form.value.bullets
        .split('\n')
        .map((item) => item.trim())
        .filter(Boolean),
      description: form.value.description,
      backendTerms: form.value.backendTerms,
      certs: form.value.certs
        .split(/[;；,，]/)
        .map((item) => item.trim())
        .filter(Boolean),
      keywords: form.value.keywords
        .split(/[;；,，]/)
        .map((item) => item.trim())
        .filter(Boolean),
    })
    ElMessage.success('自检完成')
  } catch (error) {
    ElMessage.error('自检失败，请检查后端服务是否正常')
    console.error(error)
  } finally {
    loading.value = false
  }
}

/** 载入头盔违规示例，方便快速验证规则 */
function loadDemo() {
  form.value.category = '头盔'
  form.value.platform = '亚马逊'
  form.value.title = 'Full Face Helmet for CB650R CBR650R 2019-2023 ABS EPS'
  form.value.highlight = 'Compatible with Honda CB650R, absorbs impact energy'
  form.value.bullets = [
    'ABS shell with structural rigidity for maximum protection.',
    'Reduces wind noise at high speed with wide field of vision.',
    'Backend terms: cb650r helmet full face',
  ].join('\n')
  form.value.description = 'Designed for CB650R and CBR650R 2019-2023 riders. DOT approved full face helmet.'
  form.value.backendTerms = 'cb650r cbr650r honda helmet'
  form.value.certs = ''
  form.value.keywords = 'helmet, full face'
}

/** 载入尾架违规示例：中文品牌占位 + 1 Set + 无载重与免责 */
function loadRackDemo() {
  form.value.platform = '亚马逊'
  form.value.category = '尾架'
  form.value.brand = '隆鑫'
  form.value.pieceCount = 1
  form.value.title = '隆鑫 Rear Tail Rack 1 Set for CB650R'
  form.value.highlight = 'Sturdy rear rack for your bike'
  form.value.bullets = [
    'Mounts to the rear frame with the included bolts.',
    'Reinforcing ribs and side plates spread the load across the rack.',
    'Black powder-coated steel tube construction.',
    'Fits CB650R 2019-2023.',
    'Package includes 1 rack and mounting hardware.',
  ].join('\n')
  form.value.description =
    'This rear tail rack mounts to the rear frame. Reinforcing ribs spread the load so the rack stays stable on long rides.'
  form.value.backendTerms = 'rear rack tail rack luggage carrier'
  form.value.certs = ''
  form.value.keywords = ''
}

function resetForm() {
  form.value = {
    platform: '亚马逊',
    category: DEFAULT_CATEGORY,
    brand: '',
    pieceCount: undefined,
    title: '',
    highlight: '',
    bullets: '',
    description: '',
    backendTerms: '',
    certs: '',
    keywords: '',
  }
  result.value = null
}
</script>

<template>
  <div class="compliance-page">
    <el-card shadow="never">
      <template #header>
        <div class="page-header">
          <div>
            <h2>文案合规自检</h2>
            <p class="subtitle">
              纯规则校验，无需 AI · 自动核对字数、商标、认证、后台词、件数、品牌位，以及头盔安全件与尾架承重专项规则
            </p>
          </div>
          <div class="header-actions">
            <el-button link type="primary" @click="loadDemo">载入头盔违规示例</el-button>
            <el-button link type="primary" @click="loadRackDemo">载入尾架违规示例</el-button>
            <el-button link @click="resetForm">清空</el-button>
          </div>
        </div>
      </template>

      <el-row :gutter="20">
        <el-col :span="10">
          <el-form label-position="top">
            <el-row :gutter="12">
              <el-col :span="12">
                <el-form-item label="目标平台">
                  <el-select v-model="form.platform" style="width: 100%">
                    <el-option v-for="item in platforms" :key="item" :label="item" :value="item" />
                  </el-select>
                </el-form-item>
              </el-col>
              <el-col :span="12">
                <el-form-item label="商品品类">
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
            </el-row>

            <el-row :gutter="12">
              <el-col :span="16">
                <el-form-item label="品牌（选填，须为备案英文名）">
                  <el-input v-model="form.brand" placeholder="如 LONCIN，留空则不校验品牌位" />
                </el-form-item>
              </el-col>
              <el-col :span="8">
                <el-form-item label="实际件数">
                  <el-input-number
                    v-model="form.pieceCount"
                    :min="1"
                    :max="99"
                    style="width: 100%"
                    placeholder="如 1"
                  />
                </el-form-item>
              </el-col>
            </el-row>

            <el-form-item label="标题">
              <el-input v-model="form.title" placeholder="商品标题" />
              <div class="field-count">{{ form.title.length }} 字符</div>
            </el-form-item>
            <el-form-item label="一句话卖点">
              <el-input v-model="form.highlight" placeholder="Highlight" />
            </el-form-item>
            <el-form-item label="五点卖点（每行一条）">
              <el-input v-model="form.bullets" type="textarea" :rows="5" placeholder="每行输入一条卖点" />
            </el-form-item>
            <el-form-item label="详情描述">
              <el-input v-model="form.description" type="textarea" :rows="5" placeholder="商品详情" />
            </el-form-item>
            <el-form-item label="后台搜索词">
              <el-input v-model="form.backendTerms" placeholder="Search Terms，空格分隔，≤250 字节" />
            </el-form-item>
            <el-row :gutter="12">
              <el-col :span="12">
                <el-form-item label="已持认证">
                  <el-input v-model="form.certs" placeholder="如 ECE 22.06; DOT" />
                </el-form-item>
              </el-col>
              <el-col :span="12">
                <el-form-item label="埋词（选填）">
                  <el-input v-model="form.keywords" placeholder="关键词，逗号分隔" />
                </el-form-item>
              </el-col>
            </el-row>

            <el-button type="primary" style="width: 100%" :loading="loading" @click="runCheck">
              {{ loading ? '检测中…' : '开始自检' }}
            </el-button>
          </el-form>
        </el-col>

        <el-col :span="14">
          <div v-if="!result" class="empty-result">
            <el-empty description="填写文案后点击「开始自检」查看结果" />
          </div>
          <template v-else>
            <div class="result-summary">
              <el-row :gutter="12">
                <el-col :span="6">
                  <el-statistic title="合规评分" :value="result.score" suffix="分" />
                </el-col>
                <el-col :span="6">
                  <el-statistic title="必须修复" :value="result.summary.errors" />
                </el-col>
                <el-col :span="6">
                  <el-statistic title="建议确认" :value="result.summary.warnings" />
                </el-col>
                <el-col :span="6">
                  <el-statistic title="通过项" :value="result.summary.passes" />
                </el-col>
              </el-row>
              <el-alert
                :title="result.passed ? '未发现阻断项，可以进入人工复核' : `存在 ${result.summary.errors} 项阻断问题，请修复后再上架`"
                :type="result.passed ? 'success' : 'error'"
                :closable="false"
                show-icon
                class="result-alert"
              />
              <div v-if="result.summary.isSafetyPart" class="safety-badge">
                已启用安全件专项规则（头盔按头围适配 · 认证 · 安全宣称）
              </div>
            </div>

            <el-tabs type="border-card" class="result-tabs">
              <el-tab-pane :label="`必须修复 (${errors.length})`">
                <el-alert v-if="!errors.length" title="没有阻断项" type="success" :closable="false" show-icon />
                <div v-for="(item, index) in errors" :key="index" class="issue-item">
                  <div class="issue-head">
                    <el-tag :type="levelColor[item.level]" size="small" effect="dark">{{ levelTag[item.level] }}</el-tag>
                    <span class="issue-category">{{ item.category }}</span>
                    <span class="issue-field">{{ item.field }}</span>
                  </div>
                  <div class="issue-detail">{{ item.detail }}</div>
                  <div class="issue-suggestion"><b>建议：</b>{{ item.suggestion }}</div>
                </div>
              </el-tab-pane>
              <el-tab-pane :label="`建议确认 (${warnings.length})`">
                <el-alert v-if="!warnings.length" title="没有待确认项" type="success" :closable="false" show-icon />
                <div v-for="(item, index) in warnings" :key="index" class="issue-item">
                  <div class="issue-head">
                    <el-tag :type="levelColor[item.level]" size="small" effect="dark">{{ levelTag[item.level] }}</el-tag>
                    <span class="issue-category">{{ item.category }}</span>
                    <span class="issue-field">{{ item.field }}</span>
                  </div>
                  <div class="issue-detail">{{ item.detail }}</div>
                  <div class="issue-suggestion"><b>建议：</b>{{ item.suggestion }}</div>
                </div>
              </el-tab-pane>
              <el-tab-pane :label="`通过项 (${passes.length})`">
                <div class="pass-grid">
                  <div v-for="(item, index) in passes" :key="index" class="pass-item">
                    <el-tag type="success" size="small" effect="plain">通过</el-tag>
                    <span>{{ item.category }} · {{ item.field }}：{{ item.detail }}</span>
                  </div>
                </div>
              </el-tab-pane>
            </el-tabs>
          </template>
        </el-col>
      </el-row>
    </el-card>
  </div>
</template>

<style scoped>
.compliance-page { padding: 4px; }
.page-header { display: flex; justify-content: space-between; align-items: center; }
.page-header h2 { margin: 0 0 4px; font-size: 18px; }
.subtitle { margin: 0; color: var(--el-text-color-secondary); font-size: 13px; }
.header-actions { display: flex; gap: 8px; }
.field-count { text-align: right; color: var(--el-text-color-secondary); font-size: 12px; }
.empty-result { display: flex; align-items: center; min-height: 480px; }
.result-summary { margin-bottom: 16px; }
.result-alert { margin-top: 16px; }
.safety-badge {
  margin-top: 10px; padding: 8px 12px; border-radius: 6px;
  background: var(--el-color-primary-light-9); color: var(--el-color-primary); font-size: 12px;
}
.result-tabs { min-height: 420px; }
.issue-item { padding: 12px 0; border-bottom: 1px solid var(--el-border-color-lighter); }
.issue-head { display: flex; align-items: center; gap: 8px; }
.issue-category { font-weight: 600; }
.issue-field { color: var(--el-text-color-secondary); font-size: 12px; }
.issue-detail { margin: 8px 0 4px; font-size: 13px; }
.issue-suggestion { color: var(--el-text-color-secondary); font-size: 12px; line-height: 1.6; }
.pass-grid { display: flex; flex-direction: column; gap: 8px; }
.pass-item { display: flex; align-items: center; gap: 8px; font-size: 13px; color: var(--el-text-color-regular); }
</style>
