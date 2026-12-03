export const AI_PLATFORMS = ['亚马逊', 'Temu', 'TikTok'] as const;

export type AiPlatform = (typeof AI_PLATFORMS)[number];

export const AI_COPY_TYPES = ['整套文案', '标题', '五点卖点', '详情'] as const;

export type AiCopyType = (typeof AI_COPY_TYPES)[number];

/** 目标语种：英语、德语、日语、法语 */
export const AI_LANGUAGES = ['en', 'de', 'ja', 'fr'] as const;

export type AiLanguage = (typeof AI_LANGUAGES)[number];

export const AI_LANGUAGE_LABELS: Record<AiLanguage, string> = {
  en: '英语',
  de: '德语',
  ja: '日语',
  fr: '法语',
};

export const AI_LANGUAGE_NAMES: Record<AiLanguage, string> = {
  en: 'English',
  de: 'German',
  ja: 'Japanese',
  fr: 'French',
};

export class GenerateCopyDto {
  /** 发起人，用于生成记录归属 */
  userId?: number;
  productId?: number;
  productName!: string;
  /** 商品品类，安全件（头盔）会注入专项合规规则 */
  category?: string;
  /** 品牌名，用于约束标题以品牌开头 */
  brand?: string;
  platform!: AiPlatform;
  brandTone?: string;
  keywords?: string[];
  copyType!: AiCopyType;
  targetLanguage?: AiLanguage;
  /** 适配车型，原样写进文案，禁止改写车型代码 */
  fitment?: string;
  /** 已持认证的法定全称，如 ["ECE 22.06"]，为空表示没有任何认证 */
  certs?: string[];
}

export class RecommendKeywordsDto {
  productName!: string;
  platform!: AiPlatform;
  nameEn?: string;
  category?: string;
  brand?: string;
  material?: string;
  specs?: string;
  scenarios?: string;
  audience?: string;
  targetLanguage?: AiLanguage;
}

/** 快捷重写指令，与前端快捷标签保持一致 */
export const REWRITE_INSTRUCTIONS = ['更短', '更口语', '突出防水', '换钩子'] as const;

export type RewriteInstruction = (typeof REWRITE_INSTRUCTIONS)[number];

export class RewriteCopyDto {
  productName!: string;
  /** 商品品类，安全件（头盔）会注入专项合规规则 */
  category?: string;
  /** 品牌名，用于约束标题以品牌开头 */
  brand?: string;
  platform!: AiPlatform;
  copyType!: AiCopyType;
  targetLanguage!: AiLanguage;
  titleTarget!: string;
  highlightTarget?: string;
  bulletsTarget?: string[];
  descriptionTarget!: string;
  backendTermsTarget?: string;
  titleZh?: string;
  highlightZh?: string;
  bulletsZh?: string[];
  descriptionZh?: string;
  backendTermsZh?: string;
  instructions?: string[];
  note?: string;
  fitment?: string;
  certs?: string[];
}

/**
 * 合规修正入参：上版文案 + 商品事实。
 * 违规项不由此处传入，由后端按规则自动检测生成。
 */
export class FixCopyDto {
  /** 发起人，用于把修正稿落成新版本 */
  userId?: number;
  productId?: number;
  productName!: string;
  /** 商品品类，安全件（头盔）会注入专项合规规则 */
  category?: string;
  /** 品牌名，用于约束标题以品牌开头 */
  brand?: string;
  platform!: AiPlatform;
  copyType!: AiCopyType;
  targetLanguage!: AiLanguage;
  titleTarget!: string;
  highlightTarget?: string;
  bulletsTarget?: string[];
  descriptionTarget!: string;
  backendTermsTarget?: string;
  titleZh?: string;
  highlightZh?: string;
  bulletsZh?: string[];
  descriptionZh?: string;
  backendTermsZh?: string;
  /** 参与堆砌检测的关键词，可不传 */
  keywords?: string[];
  fitment?: string;
  certs?: string[];
}
