import type { CopyStatus } from './copies.types.js';

export class CreateCopyDto {
  userId?: number;
  productId?: number;
  productName!: string;
  platform!: string;
  copyType!: string;
  /** 目标语种名称：英语 / 德语 / 日语 / 法语 */
  language?: string;
  keywords?: string[];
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
  score?: number;
  status?: CopyStatus;
}

export class UpdateCopyDto {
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
  score?: number;
  status?: CopyStatus;
}

export class UpdateCopyStatusDto {
  status!: CopyStatus;
}
