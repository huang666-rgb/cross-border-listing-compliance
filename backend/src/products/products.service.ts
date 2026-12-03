import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { ResultSetHeader } from 'mysql2/promise';
import { DatabaseService } from '../database/database.service.js';
import type { CreateProductDto, ProductStatus, UpdateProductDto } from './product.dto.js';
import type { ProductRow } from './product.types.js';

const SELECT_COLUMNS = `
  id, name, name_en AS nameEn, category, brand,
  material, specs, scenarios, audience, status,
  created_at AS createdAt, updated_at AS updatedAt
`;

function requireText(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new BadRequestException(`${field} 不能为空`);
  }
  return value.trim();
}

/** 可选资料：空字符串统一存 NULL，便于后续判断“未填写” */
function optionalText(value: string | undefined): string | null {
  if (value === undefined) return null;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

function normalizeStatus(value: unknown): ProductStatus {
  if (value !== 'draft' && value !== 'online') {
    throw new BadRequestException('status 只能是 draft 或 online');
  }
  return value;
}

@Injectable()
export class ProductsService {
  constructor(private readonly database: DatabaseService) {}

  async findAll(userId: number): Promise<ProductRow[]> {
    const [rows] = await this.database.query<ProductRow[]>(
      `SELECT ${SELECT_COLUMNS} FROM products WHERE user_id = ? ORDER BY id DESC`,
      [userId],
    );
    return rows;
  }

  async findOne(id: number): Promise<ProductRow> {
    const [rows] = await this.database.query<ProductRow[]>(
      `SELECT ${SELECT_COLUMNS} FROM products WHERE id = ?`,
      [id],
    );

    if (rows.length === 0) {
      throw new NotFoundException(`商品 ${id} 不存在`);
    }

    return rows[0];
  }

  async create(dto: CreateProductDto): Promise<ProductRow> {
    const userId = Number(dto.userId);
    if (!Number.isInteger(userId) || userId <= 0) {
      throw new BadRequestException('userId 缺失或非法');
    }
    const name = requireText(dto.name, 'name');
    const category = requireText(dto.category, 'category');
    const brand = requireText(dto.brand, 'brand');
    const status = dto.status === undefined ? 'draft' : normalizeStatus(dto.status);

    const [result] = await this.database.query<ResultSetHeader>(
      `INSERT INTO products
        (user_id, name, name_en, category, brand, material, specs, scenarios, audience, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        userId,
        name,
        optionalText(dto.nameEn),
        category,
        brand,
        optionalText(dto.material),
        optionalText(dto.specs),
        optionalText(dto.scenarios),
        optionalText(dto.audience),
        status,
      ],
    );

    return this.findOne(result.insertId);
  }

  async update(id: number, dto: UpdateProductDto): Promise<ProductRow> {
    const updates: string[] = [];
    const params: unknown[] = [];

    if (dto.name !== undefined) {
      updates.push('name = ?');
      params.push(requireText(dto.name, 'name'));
    }
    if (dto.category !== undefined) {
      updates.push('category = ?');
      params.push(requireText(dto.category, 'category'));
    }
    if (dto.brand !== undefined) {
      updates.push('brand = ?');
      params.push(requireText(dto.brand, 'brand'));
    }
    if (dto.status !== undefined) {
      updates.push('status = ?');
      params.push(normalizeStatus(dto.status));
    }

    const addOptional = (column: string, value: string | undefined) => {
      if (value !== undefined) {
        updates.push(`${column} = ?`);
        params.push(optionalText(value));
      }
    };
    addOptional('name_en', dto.nameEn);
    addOptional('material', dto.material);
    addOptional('specs', dto.specs);
    addOptional('scenarios', dto.scenarios);
    addOptional('audience', dto.audience);

    if (updates.length === 0) {
      return this.findOne(id);
    }

    params.push(id);
    const [result] = await this.database.query<ResultSetHeader>(
      `UPDATE products SET ${updates.join(', ')} WHERE id = ?`,
      params,
    );

    if (result.affectedRows === 0) {
      throw new NotFoundException(`商品 ${id} 不存在`);
    }

    return this.findOne(id);
  }

  async remove(id: number): Promise<{ id: number; deleted: true }> {
    const [result] = await this.database.query<ResultSetHeader>(
      'DELETE FROM products WHERE id = ?',
      [id],
    );

    if (result.affectedRows === 0) {
      throw new NotFoundException(`商品 ${id} 不存在`);
    }

    return { id, deleted: true };
  }
}
