import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CERT_WHITELIST, suggestCert } from '../../dto/import-product.dto.js';
import { Product } from '../../entities/product.entity.js';
import type { BatchImportItemDto, CreateProductDto, UpdateProductDto } from './product.dto.js';
import { parseImportBuffer } from './product-xlsx.js';
import {
  toProductView,
  type BatchImportError,
  type BatchImportResult,
  type ImportPreviewResult,
  type ImportPreviewRow,
  type ProductListResult,
  type ProductView,
} from './product.types.js';

/** 重名判定与数据库 utf8mb4_unicode_ci 行为保持一致：去空格 + 不区分大小写 */
function normalizeProductName(value: string): string {
  return value.trim().toLocaleLowerCase();
}

function requireUserId(value: unknown): number {
  const userId = Number(value);
  if (!Number.isInteger(userId) || userId <= 0) {
    throw new BadRequestException('userId 缺失或非法');
  }
  return userId;
}

function requireName(value: unknown): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new BadRequestException('商品名不能为空');
  }
  const name = value.trim();
  if (name.length > 100) {
    throw new BadRequestException('商品名不能超过 100 字符');
  }
  return name;
}

function optionalText(value: unknown, maxLength: number, field: string): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') {
    throw new BadRequestException(`${field} 必须是文本`);
  }
  const text = value.trim();
  if (text === '') return null;
  if (text.length > maxLength) {
    throw new BadRequestException(`${field}不能超过 ${maxLength} 字符`);
  }
  return text;
}

/** 卖点 3~5 条，落库时用 `;` 拼接 */
function normalizeSellingPoints(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (!Array.isArray(value)) {
    throw new BadRequestException('卖点必须是数组');
  }
  const points = value
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter((item) => item !== '');

  if (points.length === 0) return null;
  if (points.length < 3 || points.length > 5) {
    throw new BadRequestException('卖点需要 3~5 条');
  }
  return points.join(';');
}

/** 认证必须命中白名单，未命中时给出猜测建议 */
function normalizeCert(value: unknown): string | null {
  const cert = optionalText(value, 50, '认证');
  if (cert === null) return null;

  const parts = cert
    .split(/[;；,，]/)
    .map((item) => item.trim())
    .filter((item) => item !== '');

  for (const part of parts) {
    const hit = CERT_WHITELIST.some((item) => item.toLowerCase() === part.toLowerCase());
    if (hit) continue;

    const guess = suggestCert(part);
    throw new BadRequestException(
      guess
        ? `认证「${part}」不在字典，你是想填「${guess}」吗？`
        : `认证「${part}」不在字典，可选值：${CERT_WHITELIST.join(' / ')}`,
    );
  }

  return parts.join(';');
}

function buildColumns(input: {
  name?: unknown;
  category?: unknown;
  brand?: unknown;
  material?: unknown;
  sellingPoints?: unknown;
  fitment?: unknown;
  cert?: unknown;
}) {
  return {
    name: requireName(input.name),
    category: optionalText(input.category, 30, '品类'),
    brand: optionalText(input.brand, 50, '品牌'),
    material: optionalText(input.material, 50, '材质'),
    sellingPoint: normalizeSellingPoints(input.sellingPoints),
    fitment: optionalText(input.fitment, 100, '适配车型'),
    cert: normalizeCert(input.cert),
  };
}

@Injectable()
export class ProductsService {
  constructor(
    @InjectRepository(Product)
    private readonly productRepository: Repository<Product>,
  ) {}

  async findAll(
    userId: number | undefined,
    page: number,
    pageSize: number,
  ): Promise<ProductListResult> {
    const safePage = Number.isInteger(page) && page > 0 ? page : 1;
    const safePageSize =
      Number.isInteger(pageSize) && pageSize > 0 ? Math.min(pageSize, 100) : 10;

    const [rows, total] = await this.productRepository.findAndCount({
      where: userId === undefined ? {} : { userId },
      order: { id: 'DESC' },
      skip: (safePage - 1) * safePageSize,
      take: safePageSize,
    });

    return { list: rows.map(toProductView), total };
  }

  async findOne(id: number): Promise<ProductView> {
    const product = await this.productRepository.findOne({ where: { id } });
    if (!product) {
      throw new NotFoundException(`商品 ${id} 不存在`);
    }
    return toProductView(product);
  }

  async create(dto: CreateProductDto): Promise<ProductView> {
    const userId = requireUserId(dto.userId);
    const columns = buildColumns(dto);

    const duplicate = await this.productRepository
      .createQueryBuilder('p')
      .where('p.userId = :userId', { userId })
      .andWhere('LOWER(TRIM(p.name)) = :name', { name: normalizeProductName(columns.name) })
      .getOne();
    if (duplicate) {
      throw new BadRequestException('商品名已存在');
    }

    const saved = await this.productRepository.save(
      this.productRepository.create({ ...columns, userId }),
    );
    return toProductView(saved);
  }

  async update(id: number, dto: UpdateProductDto): Promise<ProductView> {
    const product = await this.productRepository.findOne({ where: { id } });
    if (!product) {
      throw new NotFoundException(`商品 ${id} 不存在`);
    }

    if (dto.name !== undefined) product.name = requireName(dto.name);
    if (dto.category !== undefined) product.category = optionalText(dto.category, 30, '品类');
    if (dto.brand !== undefined) product.brand = optionalText(dto.brand, 50, '品牌');
    if (dto.material !== undefined) product.material = optionalText(dto.material, 50, '材质');
    if (dto.sellingPoints !== undefined) {
      product.sellingPoint = normalizeSellingPoints(dto.sellingPoints);
    }
    if (dto.fitment !== undefined) product.fitment = optionalText(dto.fitment, 100, '适配车型');
    if (dto.cert !== undefined) product.cert = normalizeCert(dto.cert);

    const saved = await this.productRepository.save(product);
    return toProductView(saved);
  }

  /** 删除商品：保留历史生成记录与文案，只解除 generation.product_id 引用 */
  async remove(id: number): Promise<{ deleted: boolean }> {
    const product = await this.productRepository.findOne({ where: { id } });
    if (!product) {
      throw new NotFoundException(`商品 ${id} 不存在`);
    }

    await this.productRepository.manager.query(
      'UPDATE generation SET product_id = NULL WHERE product_id = ?',
      [id],
    );
    await this.productRepository.remove(product);
    return { deleted: true };
  }

  /** 只解析校验、不写库：逐行给出是否可导入，含与库内重名判断 */
  async previewImport(userId: number, buffer: Buffer): Promise<ImportPreviewResult> {
    const parsed = parseImportBuffer(buffer);

    const existing = await this.productRepository.find({
      where: { userId },
      select: { id: true, name: true },
    });
    const existingNames = new Set(existing.map((row) => normalizeProductName(row.name)));

    const rows: ImportPreviewRow[] = [];
    const fileNames = new Set<string>();

    for (const error of parsed.errors) {
      rows.push({
        row: error.row,
        valid: false,
        name: '',
        category: '',
        brand: '',
        sellingPoints: [],
        fitment: '',
        cert: '',
        reason: error.reason,
      });
    }

    for (const item of parsed.rows) {
      const nameKey = normalizeProductName(item.name);
      let reason: string | null = null;

      if (existingNames.has(nameKey)) {
        reason = '商品名已存在';
      } else if (fileNames.has(nameKey)) {
        reason = '文件内商品名重复';
      } else {
        fileNames.add(nameKey);
      }

      rows.push({
        row: item.row,
        valid: reason === null,
        name: item.name,
        category: item.category,
        brand: item.brand,
        sellingPoints: item.sellingPoints,
        fitment: item.fitment,
        cert: item.cert,
        reason,
      });
    }

    rows.sort((a, b) => a.row - b.row);
    const validCount = rows.filter((row) => row.valid).length;

    return {
      total: rows.length,
      validCount,
      invalidCount: rows.length - validCount,
      rows,
    };
  }

  /** 解析 xlsx 并逐行入库，归属固定为当前登录账号，忽略请求里传入的 userId */
  async importFromBuffer(userId: number, buffer: Buffer): Promise<BatchImportResult> {
    const parsed = parseImportBuffer(buffer);
    if (parsed.rows.length === 0 && parsed.errors.length === 0) {
      throw new BadRequestException('文件中没有可导入的商品数据');
    }

    let ok = 0;
    const errors: BatchImportError[] = [...parsed.errors];

    // 同一账号下商品名不允许重复：先取库里已有的名字，再拦截文件内部重复
    const existing = await this.productRepository.find({
      where: { userId },
      select: { id: true, name: true },
    });
    const existingNames = new Set(existing.map((row) => normalizeProductName(row.name)));
    const fileNames = new Set<string>();

    for (const item of parsed.rows) {
      const nameKey = normalizeProductName(item.name);
      if (existingNames.has(nameKey)) {
        errors.push({ row: item.row, reason: '商品名已存在，已跳过' });
        continue;
      }
      if (fileNames.has(nameKey)) {
        errors.push({ row: item.row, reason: '文件内商品名重复，已跳过' });
        continue;
      }

      try {
        await this.productRepository.save(
          this.productRepository.create({
            userId,
            name: item.name,
            category: item.category || null,
            brand: item.brand || null,
            material: item.material || null,
            sellingPoint: item.sellingPoints.join(';'),
            fitment: item.fitment || null,
            cert: item.cert || null,
          }),
        );
        fileNames.add(nameKey);
        ok += 1;
      } catch {
        errors.push({ row: item.row, reason: '写入数据库失败' });
      }
    }

    return { ok, failed: errors.length, errors };
  }

  async batchImport(userIdValue: unknown, itemsValue: unknown): Promise<BatchImportResult> {
    const userId = requireUserId(userIdValue);

    if (!Array.isArray(itemsValue)) {
      throw new BadRequestException('items 必须是数组');
    }
    if (itemsValue.length === 0) {
      throw new BadRequestException('items 不能为空');
    }

    let ok = 0;
    const errors: BatchImportError[] = [];

    for (let index = 0; index < itemsValue.length; index += 1) {
      const row = index + 1;
      const item = itemsValue[index] as BatchImportItemDto;

      let columns: ReturnType<typeof buildColumns>;
      try {
        columns = buildColumns(item ?? {});
      } catch (error) {
        errors.push({
          row,
          reason: error instanceof Error ? error.message : '数据格式不合法',
        });
        continue;
      }

      try {
        await this.productRepository.save(
          this.productRepository.create({ ...columns, userId }),
        );
        ok += 1;
      } catch (error) {
        errors.push({
          row,
          reason: error instanceof Error ? error.message : '写入数据库失败',
        });
      }
    }

    return { ok, failed: errors.length, errors };
  }
}
