export type Platform = '亚马逊' | 'Temu' | 'TikTok'

export type CopyType = '整套文案' | '标题' | '五点卖点' | '详情'

/** 目标语种：英语、德语、日语、法语 */
export type TargetLanguage = 'en' | 'de' | 'ja' | 'fr'

export const TARGET_LANGUAGES: Array<{ value: TargetLanguage; label: string }> = [
  { value: 'en', label: '英语' },
  { value: 'de', label: '德语' },
  { value: 'ja', label: '日语' },
  { value: 'fr', label: '法语' },
]

export const LANGUAGE_LABELS: Record<TargetLanguage, string> = {
  en: '英语',
  de: '德语',
  ja: '日语',
  fr: '法语',
}

/** 结构化文案：标题 → 一句话卖点 → 五点描述 → 详情 → 后台搜索词 */
export interface CopyContent {
  title: string
  /** 第二层：一句话卖点 */
  highlight: string
  bullets: string[]
  description: string
  /** 后台搜索词，按 UTF-8 字节校验 */
  backendTerms: string
}

/** 一个文案版本 = 参数快照 + 目标语种交付稿 + 中文参考 */
export interface CopyVersion {
  id: number
  platform: Platform
  copyType: CopyType
  language: TargetLanguage
  time: string
  zh: CopyContent
  /** 目标语种交付稿（英语/德语/日语/法语） */
  target: CopyContent
  /** 落库后的文案记录 id，未保存成功时为空 */
  copyId?: number
  /** 安全分：质量校验通过率 */
  score?: number
  status?: 'draft' | 'adopted'
}

export interface CheckItem {
  label: string
  pass: boolean
  detail: string
}

export interface PlatformRule {
  titleMax: number
  highlightMax: number
  bulletMax: number
  bulletLenMax: number
  descMax: number
  /** 后台搜索词按 UTF-8 字节计 */
  backendTermsBytesMax: number
}

/**
 * 平台字数额度，与后端 backend/src/ai/prompts/rules.ts 保持一致（2026-11 校准）。
 * 长度单位：标题 / 一句话卖点 / 卖点 / 详情按字符数；后台搜索词按 UTF-8 字节。
 */
export const PLATFORM_RULES: Record<Platform, PlatformRule> = {
  亚马逊: {
    titleMax: 75,
    highlightMax: 125,
    bulletMax: 5,
    bulletLenMax: 255,
    descMax: 2000,
    backendTermsBytesMax: 249,
  },
  Temu: {
    titleMax: 500,
    highlightMax: 125,
    bulletMax: 6,
    bulletLenMax: 116,
    descMax: 10000,
    backendTermsBytesMax: 200,
  },
  TikTok: {
    titleMax: 255,
    highlightMax: 150,
    bulletMax: 5,
    bulletLenMax: 250,
    descMax: 10000,
    backendTermsBytesMax: 150,
  },
}

/** 风险词先取常见绝对化/承诺类词，后续做成按平台维护的词库 */export const BANNED_WORDS = [
  'best seller',
  '#1',
  'guaranteed',
  'free shipping',
  'fda',
  'cure',
  'miracle',
  'bestseller',
  'garantiert',
  'kostenloser versand',
  'meilleure vente',
  'livraison gratuite',
  '送料無料',
  '絶対',
]

/** 车型品牌词：文案里只能写车型代码，不能写这些品牌名 */
export const VEHICLE_BRANDS = [
  'honda',
  'yamaha',
  'suzuki',
  'kawasaki',
  'harley',
  'ducati',
  'triumph',
  'aprilia',
  'ktm',
  '本田',
  '雅马哈',
  '铃木',
  '川崎',
  '哈雷',
  '杜卡迪',
  '宝马',
]

/** 未持证却声称通过审核的措辞 */
export const CERT_BAD_PHRASES = [
  'dot approved',
  'ece approved',
  'approved by dot',
  'certified by dot',
  'fda approved',
]
