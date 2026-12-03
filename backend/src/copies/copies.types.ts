import type { RowDataPacket } from 'mysql2';

export type CopyStatus = 'draft' | 'adopted';

export interface CopyRow extends RowDataPacket {
  id: number;
  generationId?: number;
  userId: number | null;
  productId: number | null;
  productName: string;
  platform: string;
  copyType: string;
  language: string;
  keywords: string | null;
  titleTarget: string | null;
  highlightTarget: string | null;
  bulletsTarget: unknown;
  descriptionTarget: string | null;
  backendTermsTarget: string | null;
  titleZh: string | null;
  highlightZh: string | null;
  bulletsZh: unknown;
  descriptionZh: string | null;
  backendTermsZh: string | null;
  score: number;
  status: CopyStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface CopyItem {
  id: number;
  userId: number | null;
  productId: number | null;
  productName: string;
  platform: string;
  copyType: string;
  /** 目标语种名称：英语 / 德语 / 日语 / 法语 */
  language: string;
  keywords: string[];
  titleTarget: string;
  highlightTarget: string;
  bulletsTarget: string[];
  descriptionTarget: string;
  backendTermsTarget: string;
  titleZh: string;
  highlightZh: string;
  bulletsZh: string[];
  descriptionZh: string;
  backendTermsZh: string;
  score: number;
  status: CopyStatus;
  createdAt: Date;
  updatedAt: Date;
}
