import { http } from './http';

/** 旧商品接口返回的状态，仅供 AI 页兼容 */
export type LegacyProductStatus = 'draft' | 'online';

/** AI 页使用的商品资料（由新商品表映射而来，保持原字段形状） */
export interface Product {
  id: number;
  name: string;
  nameEn: string | null;
  category: string;
  brand: string;
  material: string | null;
  specs: string | null;
  scenarios: string | null;
  audience: string | null;
  /** 已持认证，如 ECE 22.06；空表示没有认证 */
  cert: string;
  status: LegacyProductStatus;
  createdAt: string;
  updatedAt: string;
}

/** 商品管理列表记录，字段与后端 product 表一致 */
export interface ProductRecord {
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

export interface ProductListResult {
  list: ProductRecord[];
  total: number;
}

export interface ProductInput {
  name: string;
  category: string;
  brand: string;
  material: string;
  sellingPoints: string[];
  fitment: string;
  cert: string;
}

export interface BatchImportError {
  row: number;
  reason: string;
}

export interface BatchImportResult {
  ok: number;
  failed: number;
  errors: BatchImportError[];
}

/** 导入预校验的单行结果 */
export interface ImportPreviewRow {
  row: number;
  valid: boolean;
  name: string;
  category: string;
  brand: string;
  sellingPoints: string[];
  fitment: string;
  cert: string;
  reason: string | null;
}

export interface ImportPreviewResult {
  total: number;
  validCount: number;
  invalidCount: number;
  rows: ImportPreviewRow[];
}

function toLegacyProduct(record: ProductRecord): Product {
  return {
    id: record.id,
    name: record.name,
    nameEn: null,
    category: record.category,
    brand: record.brand,
    material: record.material || null,
    // 适配车型充当规格信息，其余旧字段新表已无对应列
    specs: record.fitment || null,
    scenarios: null,
    audience: null,
    cert: record.cert,
    status: 'draft',
    createdAt: record.createdAt,
    updatedAt: record.createdAt,
  };
}

export async function fetchProducts(
  userId: number,
  page = 1,
  pageSize = 10,
): Promise<ProductListResult> {
  const { data } = await http.get<ProductListResult>('/api/products', {
    params: { userId, page, pageSize },
  });
  return data;
}

/** 供 AI 页读取商品资料，内部把新表字段映射回旧结构 */
export async function fetchProduct(id: number): Promise<Product> {
  const { data } = await http.get<ProductRecord>(`/api/products/${id}`);
  return toLegacyProduct(data);
}

export async function createProduct(userId: number, input: ProductInput): Promise<ProductRecord> {
  const { data } = await http.post<ProductRecord>('/api/products', { ...input, userId });
  return data;
}

export async function updateProduct(id: number, input: ProductInput): Promise<ProductRecord> {
  const { data } = await http.put<ProductRecord>(`/api/products/${id}`, input);
  return data;
}

export async function deleteProduct(id: number): Promise<void> {
  await http.delete(`/api/products/${id}`);
}

export async function downloadProductTemplate(): Promise<Blob> {
  const { data } = await http.get<Blob>('/api/products/template', {
    responseType: 'blob',
    timeout: 30000,
  });
  return data;
}

/** 导入预校验：后端解析并逐行校验（含库内重名、认证白名单），不写库 */
export function previewProducts(file: File): Promise<ImportPreviewResult> {
  const formData = new FormData();
  formData.append('file', file);
  return http
    .post<ImportPreviewResult>('/api/products/import-preview', formData, { timeout: 60000 })
    .then((response) => response.data);
}

export function importProducts(file: File, userId: number): Promise<BatchImportResult> {
  const formData = new FormData();
  formData.append('file', file);
  // TODO: 等 JWT 接入后由服务端身份决定归属，userId 仅过渡传参
  formData.append('userId', String(userId));
  return http
    .post<BatchImportResult>('/api/products/import', formData, { timeout: 60000 })
    .then((response) => response.data);
}
