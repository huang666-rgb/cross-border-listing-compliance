import { http } from './http'
import type { Platform } from '@/types/copy'

export interface CheckCopyInput {
  platform: Platform
  category?: string
  /** 品牌名，用于校验标题是否品牌在首位 */
  brand?: string
  /** 商品实际件数：1 表示单件，标题写 1 Set 即判规格不实 */
  pieceCount?: number
  title?: string
  highlight?: string
  bullets?: string[]
  description?: string
  backendTerms?: string
  certs?: string[]
  keywords?: string[]
}

export interface ComplianceIssue {
  level: 'error' | 'warning' | 'pass'
  category: string
  field: string
  detail: string
  suggestion: string
}

export interface ComplianceStats {
  titleChars: number
  highlightChars: number
  bulletsChars: number[]
  descriptionChars: number
  backendBytes: number
  titleMax: number
  highlightMax: number
  bulletLenMax: number
  bulletMax: number
  descMax: number
  backendBytesMax: number
}

export interface CheckCopyResult {
  passed: boolean
  score: number
  issues: ComplianceIssue[]
  stats: ComplianceStats
  summary: {
    errors: number
    warnings: number
    passes: number
    isSafetyPart: boolean
  }
}

/** 纯规则自检，不走 AI，秒级返回 */
export async function checkCopy(input: CheckCopyInput): Promise<CheckCopyResult> {
  const { data } = await http.post<CheckCopyResult>('/compliance/check', input)
  return data
}
