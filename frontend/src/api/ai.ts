import { http } from './http';
import type { CopyContent, TargetLanguage } from '@/types/copy';

export interface KeywordContext {
  productName: string;
  platform: string;
  nameEn?: string;
  category?: string;
  brand?: string;
  material?: string;
  specs?: string;
  scenarios?: string;
  audience?: string;
  targetLanguage?: TargetLanguage;
}

export async function recommendKeywords(context: KeywordContext): Promise<string[]> {
  const { data } = await http.post<{ keywords: string[] }>('/ai/keywords', context, {
    timeout: 60000,
  });
  return data.keywords;
}

export interface RewriteCopyInput {
  productName: string;
  platform: string;
  copyType: string;
  targetLanguage: TargetLanguage;
  titleTarget?: string;
  highlightTarget?: string;
  bulletsTarget?: string[];
  descriptionTarget?: string;
  backendTermsTarget?: string;
  titleZh?: string;
  highlightZh?: string;
  bulletsZh?: string[];
  descriptionZh?: string;
  backendTermsZh?: string;
  /** 快捷指令：更短 / 更口语 / 突出防水 / 换钩子 */
  instructions?: string[];
  note?: string;
}

export interface RewriteCopyResponse {
  zh: CopyContent;
  target: CopyContent;
  targetLanguage: TargetLanguage;
  meta: {
    model: string;
    latencyMs: number;
  };
}

export async function rewriteCopy(input: RewriteCopyInput): Promise<RewriteCopyResponse> {
  const { data } = await http.post<RewriteCopyResponse>('/ai/rewrite', input, {
    timeout: 90000,
  });
  return data;
}

/** 单条违规项：类别 + 所在字段 + 修正指令 */
export interface CopyViolation {
  category: string
  field: string
  instruction: string
}

export interface FixCopyInput extends RewriteCopyInput {
  userId?: number
  productId?: number
  /** 商品品类，安全件（头盔）触发专项规则 */
  category?: string
  /** 品牌名，约束标题以品牌开头 */
  brand?: string
  keywords?: string[]
  fitment?: string
  certs?: string[]
}

export interface FixCopyResponse {
  zh: CopyContent
  target: CopyContent
  targetLanguage: TargetLanguage
  /** 本次检测到的违规项，为空表示无需修正 */
  violations: CopyViolation[]
  /** 已修正但仍有轻微提示（如关键词次数） */
  warnings?: string[]
  revisionNote: string
  meta: {
    model: string
    latencyMs: number
    generationId?: number
    copyId?: number
  }
}

export async function fixCopy(input: FixCopyInput): Promise<FixCopyResponse> {
  const { data } = await http.post<FixCopyResponse>('/ai/fix', input, {
    timeout: 90000,
  })
  return data
}
