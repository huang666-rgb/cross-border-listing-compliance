﻿﻿﻿﻿﻿<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage } from 'element-plus'
import axios from 'axios'
import {
  BANNED_WORDS,
  CERT_BAD_PHRASES,
  LANGUAGE_LABELS,
  PLATFORM_RULES,
  TARGET_LANGUAGES,
  VEHICLE_BRANDS,
  type CheckItem,
  type CopyContent,
  type CopyType,
  type CopyVersion,
  type Platform,
  type TargetLanguage,
} from '@/types/copy'
import { http } from '@/api/http'
import { fetchProduct, type Product } from '@/api/products'
import EmptyHint from '@/components/EmptyHint.vue'
import { recommendKeywords, rewriteCopy, fixCopy, type CopyViolation } from '@/api/ai'
import {
  createCopy,
  deleteCopy,
  updateCopy,
  type CreateCopyInput,
} from '@/api/copies'
import { splitKeywords } from '@/utils/copy'
import { useUserStore } from '@/stores/user'

interface GenerateResponse {
  zh: CopyContent
  target: CopyContent
  targetLanguage: TargetLanguage
  /** 不阻断生成的提示项，如关键词重复、未融入 */
  warnings?: string[]
  meta: {
    model: string
    latencyMs: number
    generationId?: number
    copyId?: number
  }
}

const route = useRoute()
const userStore = useUserStore()

const platforms: Platform[] = ['亚马逊', 'Temu', 'TikTok']
const copyTypes: CopyType[] = ['整套文案', '标题', '五点卖点', '详情']
const tones = ['专业可靠', '亲和口语', '高性价比']
const rewriteChips = ['更短', '更口语', '突出防水', '换钩子']

const form = reactive({
  productName: (route.query.name as string) || '',
  platform: '亚马逊' as Platform,
  language: 'en' as TargetLanguage,
  brandTone: '专业可靠',
  keywords: '',
  copyType: '整套文案' as CopyType,
})

const versions = ref<CopyVersion[]>([])
const result = ref<CopyVersion | null>(null)
const activeVersionId = ref(0)
const activeLang = ref<'target' | 'zh'>('target')
const loading = ref(false)
const selectedChips = ref<string[]>([])
const rewriteNote = ref('')
const rewriting = ref(false)
const fixing = ref(false)
/** 合规修正结果提示与检测到的违规项 */
const fixNote = ref('')
const fixViolations = ref<CopyViolation[]>([])
/** 生成/修正后的非阻断提示（关键词重复等） */
const warnList = ref<string[]>([])
const productContext = ref<Product | null>(null)
const productId = ref<number | null>(null)
const keywordLoading = ref(false)
const keywordNote = ref('')
const adopting = ref(false)
/** 记录最近一次自动推荐的关键词，用于判断用户是否手动改过 */
const lastRecommended = ref('')

const keywordList = computed(() => splitKeywords(form.keywords))

/** 文本域出现中文逗号时实时提示 */
const hasChineseComma = computed(() => /，/.test(form.keywords))

const targetLabel = computed(() => LANGUAGE_LABELS[result.value?.language ?? form.language])

/** 英文词按词边界匹配，避免 secure 命中 cure；中文等退化为子串匹配 */
function containsWord(text: string, word: string): boolean {
  if (/^[a-z0-9\s-]+$/i.test(word)) {
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    return new RegExp(`\\b${escaped}\\b`, 'i').test(text)
  }
  return text.includes(word)
}

/** 统计词元覆盖率时忽略的连接词，与后端规则保持一致 */
const KEYWORD_STOP_WORDS = new Set(['for', 'with', 'and', 'the', 'of', 'to', 'on', 'in', 'a', 'an'])

/** 长尾关键词拆成词元，允许拆开融入正文，不要求整串照抄 */
function isKeywordCovered(text: string, keyword: string): boolean {
  if (containsWord(text, keyword.toLowerCase())) return true
  const tokens = keyword
    .toLowerCase()
    .split(/[\s\-/]+/)
    .map((token) => token.trim())
    .filter((token) => token !== '' && !KEYWORD_STOP_WORDS.has(token))
  if (tokens.length <= 1) return false
  const hit = tokens.filter((token) => containsWord(text, token)).length
  return hit / tokens.length >= 0.6
}

const checks = computed<CheckItem[]>(() => {
  const version = result.value
  if (!version) return []

  const rules = PLATFORM_RULES[version.platform]
  const target = version.target
  const highlight = target.highlight ?? ''
  const backendTerms = target.backendTerms ?? ''
  const items: CheckItem[] = []

  if (target.title.trim()) {
    items.push({
      label: '标题长度',
      pass: target.title.length <= rules.titleMax,
      detail: `${target.title.length} / ${rules.titleMax} 字符`,
    })
  }

  if (highlight.trim()) {
    items.push({
      label: '一句话卖点',
      pass: highlight.length <= rules.highlightMax,
      detail: `${highlight.length} / ${rules.highlightMax} 字符`,
    })
  }

  if (target.bullets.length > 0) {
    items.push({
      label: '卖点条数',
      pass: target.bullets.length === rules.bulletMax,
      detail: `${target.bullets.length} / 要求恰好 ${rules.bulletMax} 条`,
    })

    const longest = Math.max(...target.bullets.map((bullet) => bullet.length))
    items.push({
      label: '单条卖点长度',
      pass: longest <= rules.bulletLenMax,
      detail: `最长 ${longest} / ${rules.bulletLenMax} 字符`,
    })
  }

  if (target.description.trim()) {
    items.push({
      label: '详情长度',
      pass: target.description.length <= rules.descMax,
      detail: `${target.description.length} / ${rules.descMax} 字符`,
    })
  }

  if (backendTerms.trim()) {
    const bytes = new TextEncoder().encode(backendTerms).length
    items.push({
      label: '后台搜索词',
      pass: bytes <= rules.backendTermsBytesMax,
      detail: `${bytes} / ${rules.backendTermsBytesMax} 字节`,
    })
  }

  const fullText = [target.title, highlight, ...target.bullets, target.description, backendTerms]
    .join(' ')
    .toLowerCase()

  const hitWords = BANNED_WORDS.filter((word) => containsWord(fullText, word))
  items.push({
    label: '平台风险词',
    pass: hitWords.length === 0,
    detail: hitWords.length > 0 ? `命中：${hitWords.join('、')}` : '未命中风险词',
  })

  const brandHits = VEHICLE_BRANDS.filter((word) => containsWord(fullText, word))
  items.push({
    label: '车型品牌词',
    pass: brandHits.length === 0,
    detail:
      brandHits.length > 0
        ? `命中：${brandHits.join('、')}，只能写车型代码`
        : '只写车型代码，未出现品牌名',
  })

  const badCert = CERT_BAD_PHRASES.filter((word) => containsWord(fullText, word))
  items.push({
    label: '认证措辞',
    pass: badCert.length === 0,
    detail: badCert.length > 0 ? `未持证表述：${badCert.join('、')}` : '未出现未持证表述',
  })

  const fitment = (productContext.value?.specs ?? '').trim()
  if (fitment) {
    const models = fitment
      .split(/[;；]/)
      .map((item) => item.trim().split(/\s+/)[0] ?? '')
      .filter((item) => item !== '')
    const missingModels = models.filter((model) => !fullText.includes(model.toLowerCase()))
    items.push({
      label: '适配车型覆盖',
      pass: missingModels.length === 0,
      detail:
        missingModels.length === 0
          ? `${models.length} 个车型代码均已出现`
          : `缺少：${missingModels.join('、')}`,
    })
  }

  if (keywordList.value.length > 0) {
    const totalKeywords = keywordList.value.length
    const missing = keywordList.value.filter((keyword) => !isKeywordCovered(fullText, keyword))
    const covered = totalKeywords - missing.length
    items.push({
      label: '关键词覆盖',
      // 与后端一致：长尾词按词元判定，覆盖过半即通过
      pass: covered >= Math.ceil(totalKeywords / 2),
      detail:
        missing.length === 0
          ? `${totalKeywords} / ${totalKeywords} 已覆盖`
          : `已覆盖 ${covered} / ${totalKeywords}，未融入：${missing.join('、')}`,
    })
  }

  if (target.bullets.length > 0 && version.zh.bullets.length > 0) {
    items.push({
      label: '双语卖点对齐',
      pass: target.bullets.length === version.zh.bullets.length,
      detail: `${LANGUAGE_LABELS[version.language]} ${target.bullets.length} 条 / 中文 ${version.zh.bullets.length} 条`,
    })
  }

  return items
})

const passedCount = computed(() => checks.value.filter((item) => item.pass).length)
const allPassed = computed(() => checks.value.length > 0 && passedCount.value === checks.value.length)

function formatTime(date: Date) {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function resolveErrorMessage(error: unknown) {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as { message?: string | string[] } | undefined
    if (Array.isArray(data?.message)) return data.message.join('；')
    if (data?.message) return data.message
    if (error.code === 'ECONNABORTED') return '生成超时，请重试'
    return '无法连接后端，请确认 3000 端口服务已启动'
  }
  return '操作失败，请稍后重试'
}

async function autoRecommendKeywords(replace = false) {
  const productName = form.productName.trim()
  if (!productName) {
    ElMessage.warning('请先填写商品名')
    return
  }

  keywordLoading.value = true
  keywordNote.value = ''
  try {
    const product = productContext.value
    const keywords = await recommendKeywords({
      productName,
      platform: form.platform,
      targetLanguage: form.language,
      nameEn: product?.nameEn ?? undefined,
      category: product?.category,
      brand: product?.brand,
      material: product?.material ?? undefined,
      specs: product?.specs ?? undefined,
      scenarios: product?.scenarios ?? undefined,
      audience: product?.audience ?? undefined,
    })
    // 手动点击推荐时追加到现有关键词；切换语种时整体替换，避免中英混排
    const merged = replace ? [] : [...keywordList.value]
    for (const keyword of keywords) {
      const normalized = keyword.trim()
      if (!normalized) continue
      if (!merged.some((item) => item.toLowerCase() === normalized.toLowerCase())) {
        merged.push(normalized)
      }
    }
    form.keywords = merged.join(', ')
    lastRecommended.value = form.keywords
    keywordNote.value = `已推荐 ${keywords.length} 个${LANGUAGE_LABELS[form.language]}关键词，可继续添加或删除`
  } catch (error) {
    ElMessage.error(resolveErrorMessage(error))
  } finally {
    keywordLoading.value = false
  }
}

/** 切换目标语种：关键词未被手动修改时自动换成语种对应的推荐词 */
function handleLanguageChange() {
  if (!form.keywords.trim()) {
    keywordNote.value = '可点击「自动推荐」获取对应语种关键词'
    return
  }
  if (form.keywords !== lastRecommended.value) {
    keywordNote.value = '已切换目标语种，关键词仍保留原内容，建议重新推荐'
    return
  }
  void autoRecommendKeywords(true)
}

/** 手动编辑关键词后，不再视为自动推荐结果 */
function handleKeywordsInput() {
  lastRecommended.value = ''
}

/** 一键格式化：清除多余空格与空行，统一为英文逗号分隔 */
function formatKeywords() {
  const cleaned = keywordList.value
    .map((keyword) => keyword.trim().replace(/\s+/g, ' '))
    .filter(Boolean)
  form.keywords = cleaned.join(', ')
  lastRecommended.value = ''
}

/** 清空文本域与标签预览 */
function clearKeywords() {
  form.keywords = ''
  lastRecommended.value = ''
  keywordNote.value = ''
}

/** 删除单个标签，同步回文本域 */
function removeKeyword(index: number) {
  const next = keywordList.value.filter((_, itemIndex) => itemIndex !== index)
  form.keywords = next.join(', ')
  lastRecommended.value = ''
}

onMounted(async () => {
  const rawId = Number(route.query.productId)
  if (!Number.isInteger(rawId) || rawId <= 0) return
  productId.value = rawId

  try {
    const product = await fetchProduct(rawId)
    productContext.value = product
    form.productName = product.name
    await autoRecommendKeywords()
  } catch {
    // 商品资料读取失败时保留手动填写，不阻断页面
  }
})

async function generate() {
  const productName = form.productName.trim()
  if (!productName) {
    ElMessage.warning('请先填写商品名')
    return
  }

  loading.value = true
  warnList.value = []
  try {
    const { data } = await http.post<GenerateResponse>(
      '/ai/generate',
      {
        userId: userStore.userId,
        productId: productId.value || undefined,
        productName,
        category: productContext.value?.category || undefined,
        brand: productContext.value?.brand || undefined,
        platform: form.platform,
        targetLanguage: form.language,
        brandTone: form.brandTone,
        keywords: keywordList.value,
        copyType: form.copyType,
        fitment: productContext.value?.specs ?? undefined,
        certs: productContext.value?.cert
          ? productContext.value.cert
              .split(/[;；,，]/)
              .map((item) => item.trim())
              .filter((item) => item !== '')
          : undefined,
      },
      { timeout: 90000 },
    )

    const version: CopyVersion = {
      id: Date.now(),
      platform: form.platform,
      copyType: form.copyType,
      language: data.targetLanguage,
      time: formatTime(new Date()),
      zh: data.zh,
      target: data.target,
    }

    result.value = version
    versions.value.unshift(version)
    activeVersionId.value = version.id
    activeLang.value = 'target'

    const score = checks.value.length
      ? Math.round((passedCount.value / checks.value.length) * 100)
      : 0
    version.score = score

    // 后端生成时已落库，这里只补质量分；旧接口没有 copyId 时回退为手动保存
    if (data.meta.copyId) {
      version.copyId = data.meta.copyId
      try {
        await updateCopy(version.copyId, { score })
      } catch {
        // 评分不是关键路径，失败不影响文案
      }
    } else {
      try {
        const saved = await createCopy(buildCopyPayload(version, productName, 'draft'))
        version.copyId = saved.id
      } catch {
        ElMessage.warning('文案已生成，但保存为草稿失败，点击「确认采用」可重新保存')
      }
    }

    warnList.value = data.warnings ?? []
    if (warnList.value.length > 0) {
      ElMessage.warning(
        `生成完成，有 ${warnList.value.length} 条关键词提示，可点「合规修正」自动处理`,
      )
    } else {
      ElMessage.success(`生成完成，用时 ${(data.meta.latencyMs / 1000).toFixed(1)} 秒`)
    }
  } catch (error) {
    ElMessage.error(resolveErrorMessage(error))
  } finally {
    loading.value = false
  }
}

function buildCopyPayload(
  version: CopyVersion,
  productName: string,
  status: 'draft' | 'adopted',
): CreateCopyInput {
  return {
    userId: userStore.userId,
    productId: productId.value,
    productName,
    platform: version.platform,
    copyType: version.copyType,
    language: LANGUAGE_LABELS[version.language],
    keywords: keywordList.value,
    titleTarget: version.target.title,
    highlightTarget: version.target.highlight,
    bulletsTarget: version.target.bullets,
    descriptionTarget: version.target.description,
    backendTermsTarget: version.target.backendTerms,
    titleZh: version.zh.title,
    highlightZh: version.zh.highlight,
    bulletsZh: version.zh.bullets,
    descriptionZh: version.zh.description,
    backendTermsZh: version.zh.backendTerms,
    score: version.score,
    status,
  }
}

function selectVersion(version: CopyVersion) {
  result.value = version
  activeVersionId.value = version.id
  activeLang.value = 'target'
  fixNote.value = ''
  fixViolations.value = []
  warnList.value = []
}

function formatCopy(content: CopyContent) {
  const parts: string[] = []
  if (content.title.trim()) parts.push(`Title: ${content.title}`)
  if ((content.highlight ?? '').trim()) parts.push(`Highlight: ${content.highlight}`)
  if (content.bullets.length > 0) {
    parts.push(content.bullets.map((bullet, index) => `${index + 1}. ${bullet}`).join('\n'))
  }
  if (content.description.trim()) parts.push(content.description)
  if ((content.backendTerms ?? '').trim()) parts.push(`Backend terms: ${content.backendTerms}`)
  return parts.join('\n\n')
}

async function copyResult() {
  if (!result.value) return
  const label = LANGUAGE_LABELS[result.value.language]
  try {
    await navigator.clipboard.writeText(formatCopy(result.value.target))
    ElMessage.success(`${label}文案已复制到剪贴板`)
  } catch {
    ElMessage.warning('复制失败，请手动选中文案复制')
  }
}

async function adoptResult() {
  const version = result.value
  if (!version || version.status === 'adopted') return

  const productName = form.productName.trim()
  if (!productName) {
    ElMessage.warning('请先填写商品名')
    return
  }

  adopting.value = true
  try {
    const score = checks.value.length
      ? Math.round((passedCount.value / checks.value.length) * 100)
      : 0
    version.score = score

    if (version.copyId) {
      await updateCopy(version.copyId, {
        titleTarget: version.target.title,
        highlightTarget: version.target.highlight,
        bulletsTarget: version.target.bullets,
        descriptionTarget: version.target.description,
        backendTermsTarget: version.target.backendTerms,
        titleZh: version.zh.title,
        highlightZh: version.zh.highlight,
        bulletsZh: version.zh.bullets,
        descriptionZh: version.zh.description,
        backendTermsZh: version.zh.backendTerms,
        score,
        status: 'adopted',
      })
    } else {
      const saved = await createCopy(buildCopyPayload(version, productName, 'adopted'))
      version.copyId = saved.id
    }

    version.status = 'adopted'
    ElMessage.success('已采用，可在「我的文案」中查看')
  } catch (error) {
    ElMessage.error(resolveErrorMessage(error))
  } finally {
    adopting.value = false
  }
}

async function discardResult() {
  const version = result.value
  if (!version) return

  const copyId = version.copyId
  result.value = null
  activeVersionId.value = 0
  activeLang.value = 'target'
  selectedChips.value = []
  rewriteNote.value = ''
  fixNote.value = ''
  fixViolations.value = []
  warnList.value = []
  version.copyId = undefined
  version.status = undefined

  if (copyId) {
    try {
      await deleteCopy(copyId)
    } catch {
      // 删除草稿失败不影响前端放弃操作
    }
  }

  ElMessage.info('已放弃本次生成结果，可调整参数后重新生成')
}

function toggleChip(chip: string) {
  const index = selectedChips.value.indexOf(chip)
  if (index >= 0) {
    selectedChips.value.splice(index, 1)
  } else {
    selectedChips.value.push(chip)
  }
}

async function handleRewrite() {
  const version = result.value
  if (!version) {
    ElMessage.warning('请先生成文案再重写')
    return
  }
  if (selectedChips.value.length === 0 && !rewriteNote.value.trim()) {
    ElMessage.warning('请选择重写指令或填写补充说明')
    return
  }

  rewriting.value = true
  try {
    const data = await rewriteCopy({
      productName: form.productName.trim() || '未命名商品',
      platform: version.platform,
      copyType: version.copyType,
      targetLanguage: version.language,
      titleTarget: version.target.title,
      highlightTarget: version.target.highlight,
      bulletsTarget: version.target.bullets,
      descriptionTarget: version.target.description,
      backendTermsTarget: version.target.backendTerms,
      titleZh: version.zh.title,
      highlightZh: version.zh.highlight,
      bulletsZh: version.zh.bullets,
      descriptionZh: version.zh.description,
      backendTermsZh: version.zh.backendTerms,
      instructions: selectedChips.value,
      note: rewriteNote.value.trim() || undefined,
    })

    version.target = data.target
    version.zh = data.zh
    version.time = formatTime(new Date())

    const score = checks.value.length
      ? Math.round((passedCount.value / checks.value.length) * 100)
      : 0
    version.score = score

    if (version.copyId) {
      await updateCopy(version.copyId, {
        titleTarget: data.target.title,
        highlightTarget: data.target.highlight,
        bulletsTarget: data.target.bullets,
        descriptionTarget: data.target.description,
        backendTermsTarget: data.target.backendTerms,
        titleZh: data.zh.title,
        highlightZh: data.zh.highlight,
        bulletsZh: data.zh.bullets,
        descriptionZh: data.zh.description,
        backendTermsZh: data.zh.backendTerms,
        score,
      })
    } else {
      const saved = await createCopy(
        buildCopyPayload(version, form.productName.trim() || '未命名商品', 'draft'),
      )
      version.copyId = saved.id
    }

    const used = selectedChips.value.length
      ? `「${selectedChips.value.join('」「')}」`
      : '补充说明'
    ElMessage.success(`已按${used}重写，用时 ${(data.meta.latencyMs / 1000).toFixed(1)} 秒`)
    selectedChips.value = []
    rewriteNote.value = ''
  } catch (error) {
    ElMessage.error(resolveErrorMessage(error))
  } finally {
    rewriting.value = false
  }
}

/** 合规修正：后端自动检测违规项并逐项修正，修正稿作为新版本保存 */
async function handleFix() {
  const version = result.value
  if (!version) {
    ElMessage.warning('请先生成文案再修正')
    return
  }

  const productName = form.productName.trim() || '未命名商品'
  fixing.value = true
  fixNote.value = ''
  fixViolations.value = []
  try {
    const data = await fixCopy({
      userId: userStore.userId,
      productId: productId.value || undefined,
      productName,
      category: productContext.value?.category || undefined,
      brand: productContext.value?.brand || undefined,
      platform: version.platform,
      copyType: version.copyType,
      targetLanguage: version.language,
      titleTarget: version.target.title,
      highlightTarget: version.target.highlight,
      bulletsTarget: version.target.bullets,
      descriptionTarget: version.target.description,
      backendTermsTarget: version.target.backendTerms,
      titleZh: version.zh.title,
      highlightZh: version.zh.highlight,
      bulletsZh: version.zh.bullets,
      descriptionZh: version.zh.description,
      backendTermsZh: version.zh.backendTerms,
      keywords: keywordList.value,
      fitment: productContext.value?.specs ?? undefined,
      certs: productContext.value?.cert
        ? productContext.value.cert
            .split(/[;；,，]/)
            .map((item) => item.trim())
            .filter((item) => item !== '')
        : undefined,
    })

    fixViolations.value = data.violations
    warnList.value = data.warnings ?? []
    if (data.violations.length === 0) {
      fixNote.value = data.revisionNote || '自检未发现违规项'
      ElMessage.info(fixNote.value)
      return
    }

    const fixed: CopyVersion = {
      id: Date.now(),
      platform: version.platform,
      copyType: version.copyType,
      language: data.targetLanguage,
      time: formatTime(new Date()),
      zh: data.zh,
      target: data.target,
      copyId: data.meta.copyId,
    }

    result.value = fixed
    versions.value.unshift(fixed)
    activeVersionId.value = fixed.id
    activeLang.value = 'target'
    fixNote.value = data.revisionNote || `已修正 ${data.violations.length} 项违规`

    const score = checks.value.length
      ? Math.round((passedCount.value / checks.value.length) * 100)
      : 0
    fixed.score = score
    if (fixed.copyId) {
      try {
        await updateCopy(fixed.copyId, { score })
      } catch {
        // 评分不是关键路径，失败不影响修正稿
      }
    }

    ElMessage.success(
      `已修正 ${data.violations.length} 项违规，用时 ${(data.meta.latencyMs / 1000).toFixed(1)} 秒`,
    )
  } catch (error) {
    ElMessage.error(resolveErrorMessage(error))
  } finally {
    fixing.value = false
  }
}
</script>

<template>
  <div>
    <h2 class="page-title">AI 文案台</h2>
    <p class="page-subtitle">填写商品资料，生成亚马逊、Temu、TikTok 的多语种交付稿。</p>

    <el-row :gutter="16">
      <!-- 左栏：生成参数 -->
      <el-col :span="6">
        <el-card shadow="never" header="生成参数">
          <el-form :model="form" label-position="top">
            <el-form-item label="商品名">
              <el-input v-model="form.productName" placeholder="请输入商品名" clearable />
            </el-form-item>

            <el-form-item label="平台">
              <el-select v-model="form.platform" style="width: 100%">
                <el-option v-for="item in platforms" :key="item" :label="item" :value="item" />
              </el-select>
            </el-form-item>

            <el-form-item label="目标语种">
              <el-select v-model="form.language" style="width: 100%" @change="handleLanguageChange">
                <el-option
                  v-for="item in TARGET_LANGUAGES"
                  :key="item.value"
                  :label="item.label"
                  :value="item.value"
                />
              </el-select>
            </el-form-item>

            <el-form-item label="品牌调性">
              <el-select v-model="form.brandTone" style="width: 100%">
                <el-option v-for="item in tones" :key="item" :label="item" :value="item" />
              </el-select>
            </el-form-item>

            <el-form-item label="关键词埋词">
              <el-input
                v-model="form.keywords"
                class="keyword-textarea"
                type="textarea"
                :rows="3"
                placeholder="多个关键词使用英文逗号分隔，也可以一行放置一个关键词"
                @input="handleKeywordsInput"
              />
              <div v-if="hasChineseComma" class="keyword-warning">请使用英文逗号</div>

              <div class="keyword-actions">
                <el-button size="small" @click="formatKeywords">一键格式化</el-button>
                <el-button size="small" @click="clearKeywords">清空</el-button>
                <el-button
                  link
                  type="primary"
                  :loading="keywordLoading"
                  @click="autoRecommendKeywords()"
                >
                  {{ keywordLoading ? '推荐中…' : '自动推荐' }}
                </el-button>
              </div>

              <div class="keyword-preview">
                <div v-if="keywordList.length" class="keyword-tags">
                  <el-tag
                    v-for="(keyword, index) in keywordList"
                    :key="`${keyword}-${index}`"
                    closable
                    effect="plain"
                    class="keyword-tag"
                    @close="removeKeyword(index)"
                  >
                    {{ keyword }}
                  </el-tag>
                </div>
                <div class="keyword-count">共 {{ keywordList.length }} 个关键词</div>
              </div>

              <p v-if="keywordNote" class="keyword-note">{{ keywordNote }}</p>
            </el-form-item>

            <el-form-item label="文案类型">
              <el-select v-model="form.copyType" style="width: 100%">
                <el-option v-for="item in copyTypes" :key="item" :label="item" :value="item" />
              </el-select>
            </el-form-item>

            <el-alert
              :title="`输出${LANGUAGE_LABELS[form.language]}交付稿 + 中文参考，中文仅作内部参考，导出以${LANGUAGE_LABELS[form.language]}为准`"
              type="info"
              :closable="false"
              show-icon
              class="lang-tip"
            />

            <el-button type="primary" style="width: 100%" :loading="loading" @click="generate">
              {{ loading ? '生成中...' : '生成文案' }}
            </el-button>
          </el-form>
        </el-card>
      </el-col>

      <!-- 中栏：生成结果 + 质量校验 -->
      <el-col :span="12">
        <el-card v-loading="loading" shadow="never">
          <template #header>
            <div class="card-header">
              <span>生成结果</span>
              <div v-if="result" class="header-tags">
                <el-tag size="small" effect="plain">{{ result.platform }}</el-tag>
                <el-tag size="small" effect="plain" type="warning">
                  {{ LANGUAGE_LABELS[result.language] }}
                </el-tag>
                <el-tag size="small" effect="plain" type="success">{{ result.copyType }}</el-tag>
              </div>
            </div>
          </template>

          <template v-if="result">
            <el-alert
              v-if="warnList.length"
              title="关键词提示（不影响使用）"
              type="warning"
              show-icon
              class="fix-note"
              @close="warnList = []"
            >
              <ul class="fix-list">
                <li v-for="(item, index) in warnList" :key="index">{{ item }}</li>
              </ul>
            </el-alert>

            <el-alert
              v-if="fixNote"
              :title="fixNote"
              type="success"
              show-icon
              class="fix-note"
              @close="fixNote = ''; fixViolations = []"
            >
              <ul v-if="fixViolations.length" class="fix-list">
                <li v-for="(item, index) in fixViolations" :key="index">
                  [{{ item.category }}] {{ item.field }}：{{ item.instruction }}
                </li>
              </ul>
            </el-alert>

            <el-tabs v-model="activeLang">
              <el-tab-pane :label="`${targetLabel}交付`" name="target">
                <div v-if="result.target.title" class="field">
                  <div class="field-label">标题</div>
                  <el-input v-model="result.target.title" type="textarea" :rows="2" />
                </div>

                <div v-if="(result.target.highlight ?? '').trim()" class="field">
                  <div class="field-label">一句话卖点</div>
                  <el-input v-model="result.target.highlight" type="textarea" :rows="2" />
                </div>

                <div v-if="result.target.bullets.length > 0" class="field">
                  <div class="field-label">卖点列表</div>
                  <el-input
                    v-for="(bullet, index) in result.target.bullets"
                    :key="index"
                    v-model="result.target.bullets[index]"
                    type="textarea"
                    :rows="2"
                    :placeholder="`卖点 ${index + 1}`"
                    class="bullet-input"
                  />
                </div>

                <div v-if="result.target.description" class="field">
                  <div class="field-label">详情描述</div>
                  <el-input v-model="result.target.description" type="textarea" :rows="6" />
                </div>

                <div v-if="(result.target.backendTerms ?? '').trim()" class="field">
                  <div class="field-label">后台搜索词</div>
                  <el-input v-model="result.target.backendTerms" type="textarea" :rows="2" />
                </div>

                <EmptyHint
                  v-if="!result.target.title && !result.target.bullets.length && !result.target.description"
                  text="当前类型未生成内容"
                  :size="56"
                />
              </el-tab-pane>

              <el-tab-pane label="中文参考" name="zh">
                <div class="reference">
                  <div v-if="result.zh.title" class="ref-block">
                    <div class="field-label">标题</div>
                    <p class="ref-text">{{ result.zh.title }}</p>
                  </div>
                  <div v-if="(result.zh.highlight ?? '').trim()" class="ref-block">
                    <div class="field-label">一句话卖点</div>
                    <p class="ref-text">{{ result.zh.highlight }}</p>
                  </div>
                  <div v-if="result.zh.bullets.length > 0" class="ref-block">
                    <div class="field-label">卖点列表</div>
                    <p v-for="(bullet, index) in result.zh.bullets" :key="index" class="ref-text">
                      {{ index + 1 }}. {{ bullet }}
                    </p>
                  </div>
                  <div v-if="result.zh.description" class="ref-block">
                    <div class="field-label">详情描述</div>
                    <p class="ref-text">{{ result.zh.description }}</p>
                  </div>
                  <div v-if="(result.zh.backendTerms ?? '').trim()" class="ref-block">
                    <div class="field-label">后台搜索词</div>
                    <p class="ref-text">{{ result.zh.backendTerms }}</p>
                  </div>
                </div>
              </el-tab-pane>
            </el-tabs>

            <div class="result-actions">
              <el-button plain @click="discardResult">不采纳</el-button>
              <el-button plain :loading="fixing" @click="handleFix">合规修正</el-button>
              <el-button @click="copyResult">复制{{ targetLabel }}</el-button>
              <el-button
                type="primary"
                :loading="adopting"
                :disabled="result.status === 'adopted'"
                @click="adoptResult"
              >
                {{ result.status === 'adopted' ? '已采用' : '确认采用' }}
              </el-button>
            </div>

            <el-divider content-position="left">快捷重写</el-divider>

            <div class="rewrite-chips">
              <el-check-tag
                v-for="chip in rewriteChips"
                :key="chip"
                :checked="selectedChips.includes(chip)"
                @change="toggleChip(chip)"
              >
                {{ chip }}
              </el-check-tag>
            </div>

            <el-input
              v-model="rewriteNote"
              type="textarea"
              :rows="2"
              placeholder="补充说明，例如：标题再短一点，突出防水和防滑"
              class="rewrite-note"
            />

            <el-button size="small" :loading="rewriting" @click="handleRewrite">
              按指令重写
            </el-button>
          </template>

          <EmptyHint v-else text="设置左侧参数后点击「生成文案」" />
        </el-card>

        <el-card v-if="result" shadow="never" class="check-card">
          <template #header>
            <div class="card-header">
              <span>质量校验（{{ targetLabel }}稿）</span>
              <el-tag :type="allPassed ? 'success' : 'warning'" size="small">
                {{ passedCount }} / {{ checks.length }} 通过
              </el-tag>
            </div>
          </template>

          <div v-for="item in checks" :key="item.label" class="check-item">
            <span class="check-label">{{ item.label }}</span>
            <span class="check-detail">{{ item.detail }}</span>
            <el-tag :type="item.pass ? 'success' : 'danger'" size="small" effect="light">
              {{ item.pass ? '通过' : '需调整' }}
            </el-tag>
          </div>

          <p class="check-note">规则为演示值，上线前需按平台后台的实际要求核对。</p>
        </el-card>
      </el-col>

      <!-- 右栏：历史版本 -->
      <el-col :span="6">
        <el-card shadow="never" header="历史版本">
          <EmptyHint
            v-if="versions.length === 0"
            text="生成后在这里查看历史版本"
            :size="56"
          />
          <div
            v-for="version in versions"
            :key="version.id"
            class="version-item"
            :class="{ active: version.id === activeVersionId }"
            @click="selectVersion(version)"
          >
            <div class="version-title">
              <span>{{ LANGUAGE_LABELS[version.language] }} · {{ version.platform }} · {{ version.copyType }}</span>
              <span v-if="version.status === 'adopted'" class="version-flag">已采用</span>
            </div>
            <div class="version-snippet">
              {{ (version.target.title || version.target.bullets[0] || version.target.description).slice(0, 34) }}...
            </div>
            <div class="version-time">{{ version.time }}</div>
          </div>
        </el-card>
      </el-col>
    </el-row>
  </div>
</template>

<style scoped>
.lang-tip {
  margin-bottom: 16px;
}

.card-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.header-tags {
  display: flex;
  gap: 8px;
}

.field {
  margin-bottom: 16px;
}

.field-label {
  margin-bottom: 6px;
  font-size: 13px;
  color: var(--text-secondary);
}

.bullet-input {
  margin-bottom: 8px;
}

.reference {
  padding: 16px;
  background-color: var(--panel-soft);
  border: 1px solid var(--stroke);
  border-radius: var(--radius-md);
}

.ref-block {
  margin-bottom: 14px;
}

.ref-text {
  margin: 4px 0;
  font-size: 14px;
  line-height: 1.8;
  color: var(--text-primary);
}

.result-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 8px;
}

.fix-note {
  margin-bottom: 12px;
}

.fix-list {
  margin: 6px 0 0;
  padding-left: 18px;
  font-size: 12px;
  line-height: 1.7;
}

.rewrite-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 10px;
}

.rewrite-note {
  margin-bottom: 10px;
}

.keyword-textarea :deep(.el-textarea__inner) {
  resize: none;
  line-height: 1.6;
}

.keyword-warning {
  margin-top: 6px;
  font-size: 12px;
  color: var(--el-color-warning);
}

.keyword-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 8px;
  line-height: 1.4;
}

.keyword-preview {
  margin-top: 10px;
  padding: 10px 12px;
  border: 1px dashed var(--stroke);
  border-radius: 10px;
  background-color: var(--panel-soft);
}

.keyword-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.keyword-tag {
  border-radius: 999px;
  border-color: rgba(90, 161, 90, 0.28);
  background-color: var(--primary-soft);
  color: var(--primary);
}

.keyword-tag :deep(.el-tag__close) {
  color: var(--primary);
}

.keyword-tag :deep(.el-tag__close:hover) {
  background-color: var(--primary);
  color: #fff;
}

.keyword-count {
  margin-top: 8px;
  text-align: right;
  font-size: 12px;
  color: var(--text-secondary);
}

.keyword-note {
  margin: 8px 0 0;
  font-size: 12px;
  color: var(--text-secondary);
}

.check-card {
  margin-top: 16px;
}

.check-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 0;
  border-bottom: 1px dashed var(--stroke);
}

.check-item:last-of-type {
  border-bottom: none;
}

.check-label {
  width: 100px;
  font-size: 13px;
  color: var(--text-regular);
}

.check-detail {
  flex: 1;
  font-size: 13px;
  color: var(--text-secondary);
}

.check-note {
  margin: 8px 0 0;
  font-size: 12px;
  color: var(--text-secondary);
}

.version-item {
  padding: 10px 12px;
  margin-bottom: 10px;
  border: 1px solid var(--stroke);
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition: border-color 0.2s;
}

.version-item:hover,
.version-item.active {
  border-color: rgba(90, 161, 90, 0.5);
  background-color: var(--primary-soft);
}

.version-title {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 13px;
  font-weight: 600;
  color: var(--text-primary);
}

.version-flag {
  padding: 0 6px;
  border: 1px solid rgba(61, 220, 151, 0.35);
  border-radius: 3px;
  background-color: rgba(61, 220, 151, 0.12);
  font-size: 11px;
  font-weight: 400;
  line-height: 18px;
  color: var(--green);
}

.version-snippet {
  margin: 6px 0;
  font-size: 12px;
  line-height: 1.6;
  color: var(--text-secondary);
  word-break: break-all;
}

.version-time {
  font-size: 12px;
  color: var(--text-secondary);
}

@media (max-width: 1200px) {
  .el-row {
    row-gap: 16px;
  }

  .el-col-6,
  .el-col-12 {
    max-width: 100%;
    flex: 0 0 100%;
  }
}
</style>
