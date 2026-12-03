import { Product } from '../../entities/product.entity.js';

/** 面向前端的商品视图：卖点拆成数组，空字段统一给空字符串 */
export interface ProductView {
  id: number;
  userId: number;
  name: string;
  category: string;
  brand: string;
  material: string;
  sellingPoints: string[];
  fitment: string;
  cert: string;
  createdAt: string;
}

export interface BatchImportError {
  /** 提交顺序中的行号（从 1 开始） */
  row: number;
  reason: string;
}

export interface BatchImportResult {
  ok: number;
  failed: number;
  errors: BatchImportError[];
}

export interface ProductListResult {
  list: ProductView[];
  total: number;
}

/** 导入预校验的单行结果：合法行带完整字段，非法行只带原因 */
export interface ImportPreviewRow {
  row: number;
  valid: boolean;
  name: string;
  category: string;
  brand: string;
  sellingPoints: string[];
  fitment: string;
  cert: string;
  /** 不通过时的原因；通过为 null */
  reason: string | null;
}

export interface ImportPreviewResult {
  total: number;
  validCount: number;
  invalidCount: number;
  rows: ImportPreviewRow[];
}

export interface ListQuery {
  userId?: number;
  page: number;
  pageSize: number;
}

/** 拆分库中 `;` 拼接的卖点 */
export function splitSellingPoints(value: string | null): string[] {
  if (!value) return [];
  return value
    .split(/[;；]/)
    .map((item) => item.trim())
    .filter((item) => item !== '');
}

/** 实体 → 前端视图 */
export function toProductView(product: Product): ProductView {
  return {
    id: product.id,
    userId: product.userId,
    name: product.name,
    category: product.category ?? '',
    brand: product.brand ?? '',
    material: product.material ?? '',
    sellingPoints: splitSellingPoints(product.sellingPoint),
    fitment: product.fitment ?? '',
    cert: product.cert ?? '',
    createdAt:
      product.createdAt instanceof Date
        ? product.createdAt.toISOString()
        : String(product.createdAt),
  };
}
