export interface CopyContent {
  /** 第一层：标题 */
  title: string;
  /** 第二层：一句话卖点 */
  highlight: string;
  /** 第三层：五点描述，恰好平台规定条数 */
  bullets: string[];
  /** 长描述 */
  description: string;
  /** 后台搜索词，按 UTF-8 字节校验 */
  backendTerms: string;
}

export interface GenerateCopyMeta {
  model: string;
  latencyMs: number;
  promptTokens?: number;
  completionTokens?: number;
}

export interface GenerateCopyResult {
  zh: CopyContent;
  /** 目标语种交付稿（英语/德语/日语/法语） */
  target: CopyContent;
  targetLanguage: 'en' | 'de' | 'ja' | 'fr';
  /** 不阻断生成的提示项，如关键词重复、覆盖不足 */
  warnings?: string[];
  meta: GenerateCopyMeta;
}

export interface RecommendKeywordsResult {
  keywords: string[];
  meta: GenerateCopyMeta;
}

export interface RewriteCopyResult {
  zh: CopyContent;
  target: CopyContent;
  targetLanguage: 'en' | 'de' | 'ja' | 'fr';
  meta: GenerateCopyMeta;
}

/** 自动检测出的单条违规项，同时作为修正指令传给模型 */
export interface CopyViolation {
  /** 违规类别：认证违规 / 高风险词 / 车型品牌 / 关键词堆砌 / 后台信息泄漏 / 字数超限 / 卖点条数 */
  category: string;
  /** 违规所在字段：标题 / 一句话卖点 / 第 2 条卖点 / 详情 / 后台搜索词 */
  field: string;
  /** 具体修正指令 */
  instruction: string;
}

export interface FixCopyResult {
  zh: CopyContent;
  target: CopyContent;
  targetLanguage: 'en' | 'de' | 'ja' | 'fr';
  /** 本次检测到的违规项；为空表示无需修正 */
  violations: CopyViolation[];
  /** 已修正但仍有轻微提示（如关键词次数），不阻断交付 */
  warnings?: string[];
  /** 模型给出的修正说明 */
  revisionNote: string;
  meta: GenerateCopyMeta;
}
