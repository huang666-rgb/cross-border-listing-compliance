import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { ResultSetHeader, RowDataPacket } from 'mysql2';
import { DatabaseService } from '../database/database.service.js';
import {
  AI_COPY_TYPES,
  AI_LANGUAGE_LABELS,
  AI_PLATFORMS,
} from '../ai/ai.dto.js';
import { CreateCopyDto, UpdateCopyDto } from './copies.dto.js';
import type { CopyItem, CopyRow, CopyStatus } from './copies.types.js';

const BULLET_COLUMNS = [
  'bullet1',
  'bullet2',
  'bullet3',
  'bullet4',
  'bullet5',
  'bullet6',
] as const;

const COPY_INSERT_COLUMNS = [
  'generation_id',
  'version_no',
  'copy_type',
  'status',
  'score',
  'keywords',
  'title',
  'highlight',
  ...BULLET_COLUMNS,
  'description',
  'backend_terms',
  'title_zh',
  'highlight_zh',
  'bullets_zh',
  'description_zh',
  'backend_terms_zh',
];

/** 文案正文存在 copy_text，平台/语种/归属由 generation 提供，商品名回退到 product */
const SELECT_COLUMNS = `
  ct.id,
  g.user_id AS userId,
  g.product_id AS productId,
  COALESCE(g.product_name, p.name, '') AS productName,
  g.platform,
  g.language,
  ct.copy_type AS copyType,
  ct.keywords,
  ct.title AS titleTarget,
  ct.highlight AS highlightTarget,
  JSON_ARRAY(ct.bullet1, ct.bullet2, ct.bullet3, ct.bullet4, ct.bullet5, ct.bullet6) AS bulletsTarget,
  ct.description AS descriptionTarget,
  ct.backend_terms AS backendTermsTarget,
  ct.title_zh AS titleZh,
  ct.highlight_zh AS highlightZh,
  ct.bullets_zh AS bulletsZh,
  ct.description_zh AS descriptionZh,
  ct.backend_terms_zh AS backendTermsZh,
  ct.score,
  ct.status,
  ct.created_at AS createdAt,
  ct.updated_at AS updatedAt
`;

const FROM_CLAUSE = `
  FROM copy_text ct
  JOIN generation g ON g.id = ct.generation_id
  LEFT JOIN product p ON p.id = g.product_id
`;

interface CopyBlocks {
  title?: string;
  highlight?: string;
  bullets?: string[];
  description?: string;
  backendTerms?: string;
}

const LANGUAGE_LABELS = Object.values(AI_LANGUAGE_LABELS);

@Injectable()
export class CopiesService {
  constructor(private readonly database: DatabaseService) {}

  async list(userId: number): Promise<CopyItem[]> {
    const [rows] = await this.database.query<CopyRow[]>(
      `SELECT ${SELECT_COLUMNS} ${FROM_CLAUSE} WHERE g.user_id = ? ORDER BY ct.id DESC`,
      [userId],
    );
    return rows.map((row) => this.mapRow(row));
  }

  async getById(id: number): Promise<CopyItem> {
    const row = await this.findRow(id);
    if (!row) throw new NotFoundException(`文案 ${id} 不存在`);
    return this.mapRow(row);
  }

  async create(dto: CreateCopyDto): Promise<CopyItem> {
    this.validate(dto);
    const userId = Number(dto.userId);
    if (!Number.isInteger(userId) || userId <= 0) {
      throw new BadRequestException('userId 缺失或非法');
    }

    const productName = dto.productName.trim();
    const productId = await this.resolveProductId(dto.productId, productName, userId);
    const generationId = await this.insertGeneration({
      productId,
      userId,
      productName,
      platform: dto.platform,
      language: (dto.language ?? '英语').trim() || '英语',
      copyType: dto.copyType,
      status: 'success',
    });

    try {
      const copyId = await this.insertCopyText(generationId, {
        copyType: dto.copyType,
        status: dto.status ?? 'draft',
        score: this.normalizeScore(dto.score),
        keywords: dto.keywords,
        target: {
          title: dto.titleTarget ?? '',
          highlight: dto.highlightTarget ?? '',
          bullets: this.cleanList(dto.bulletsTarget),
          description: dto.descriptionTarget ?? '',
          backendTerms: dto.backendTermsTarget ?? '',
        },
        zh: {
          title: dto.titleZh ?? '',
          highlight: dto.highlightZh ?? '',
          bullets: this.cleanList(dto.bulletsZh),
          description: dto.descriptionZh ?? '',
          backendTerms: dto.backendTermsZh ?? '',
        },
      });
      return this.getById(copyId);
    } catch (error) {
      // 文案没写成功就把生成记录回滚掉，避免留下空流水
      await this.database.query('DELETE FROM generation WHERE id = ?', [generationId]);
      throw error;
    }
  }

  /** 生成成功：写一条 generation + 一版 copy_text，返回两者 id */
  async recordGenerated(input: {
    userId?: number;
    productId?: number | null;
    productName: string;
    platform: string;
    language: string;
    copyType: string;
    keywords?: string[];
    zh: CopyBlocks;
    target: CopyBlocks;
  }): Promise<{ generationId: number; copyId: number }> {
    const userId =
      Number.isInteger(input.userId) && Number(input.userId) > 0 ? Number(input.userId) : null;
    const productId =
      Number.isInteger(input.productId) && Number(input.productId) > 0
        ? Number(input.productId)
        : await this.resolveProductId(undefined, input.productName, userId);

    const generationId = await this.insertGeneration({
      productId,
      userId,
      productName: input.productName,
      platform: input.platform,
      language: input.language,
      copyType: input.copyType,
      status: 'success',
    });

    try {
      const copyId = await this.insertCopyText(generationId, {
        copyType: input.copyType,
        status: 'draft',
        score: 0,
        keywords: input.keywords,
        target: input.target,
        zh: input.zh,
      });
      return { generationId, copyId };
    } catch (error) {
      await this.database.query('DELETE FROM generation WHERE id = ?', [generationId]);
      throw error;
    }
  }

  /** 生成被拦截或失败：只写 generation 留痕，不产生文案 */
  async recordFailed(input: {
    userId?: number;
    productName: string;
    platform: string;
    language: string;
    copyType: string;
    status: 'blocked' | 'failed';
    reason: string;
  }): Promise<void> {
    const userId =
      Number.isInteger(input.userId) && Number(input.userId) > 0 ? Number(input.userId) : null;
    await this.insertGeneration({
      productId: null,
      userId,
      productName: input.productName,
      platform: input.platform,
      language: input.language,
      copyType: input.copyType,
      status: input.status,
      blockReason: input.reason.slice(0, 500),
    });
  }

  async updateStatus(id: number, status: CopyStatus): Promise<CopyItem> {
    if (status !== 'draft' && status !== 'adopted') {
      throw new BadRequestException('状态只能是 draft 或 adopted');
    }
    const [result] = await this.database.query<ResultSetHeader>(
      'UPDATE copy_text SET status = ? WHERE id = ?',
      [status, id],
    );
    if (result.affectedRows === 0) {
      throw new NotFoundException(`文案 ${id} 不存在`);
    }
    return this.getById(id);
  }

  async update(id: number, dto: UpdateCopyDto): Promise<CopyItem> {
    const row = await this.findRow(id);
    if (!row) throw new NotFoundException(`文案 ${id} 不存在`);

    const sets: string[] = [];
    const params: Array<string | number> = [];

    if (dto.titleTarget !== undefined) {
      sets.push('title = ?');
      params.push(dto.titleTarget);
    }
    if (dto.highlightTarget !== undefined) {
      sets.push('highlight = ?');
      params.push(dto.highlightTarget);
    }
    if (dto.bulletsTarget !== undefined) {
      if (!Array.isArray(dto.bulletsTarget)) {
        throw new BadRequestException('bulletsTarget 必须是字符串数组');
      }
      const padded = this.padBullets(
        this.cleanList(dto.bulletsTarget).slice(0, BULLET_COLUMNS.length),
      );
      BULLET_COLUMNS.forEach((column, index) => {
        sets.push(`${column} = ?`);
        params.push(padded[index] ?? '');
      });
    }
    if (dto.descriptionTarget !== undefined) {
      sets.push('description = ?');
      params.push(dto.descriptionTarget);
    }
    if (dto.backendTermsTarget !== undefined) {
      sets.push('backend_terms = ?');
      params.push(dto.backendTermsTarget);
    }
    if (dto.titleZh !== undefined) {
      sets.push('title_zh = ?');
      params.push(dto.titleZh);
    }
    if (dto.highlightZh !== undefined) {
      sets.push('highlight_zh = ?');
      params.push(dto.highlightZh);
    }
    if (dto.bulletsZh !== undefined) {
      if (!Array.isArray(dto.bulletsZh)) {
        throw new BadRequestException('bulletsZh 必须是字符串数组');
      }
      sets.push('bullets_zh = ?');
      params.push(JSON.stringify(this.cleanList(dto.bulletsZh)));
    }
    if (dto.descriptionZh !== undefined) {
      sets.push('description_zh = ?');
      params.push(dto.descriptionZh);
    }
    if (dto.backendTermsZh !== undefined) {
      sets.push('backend_terms_zh = ?');
      params.push(dto.backendTermsZh);
    }
    if (dto.score !== undefined) {
      sets.push('score = ?');
      params.push(this.normalizeScore(dto.score));
    }
    if (dto.status !== undefined) {
      if (dto.status !== 'draft' && dto.status !== 'adopted') {
        throw new BadRequestException('状态只能是 draft 或 adopted');
      }
      sets.push('status = ?');
      params.push(dto.status);
    }

    if (sets.length === 0) {
      throw new BadRequestException('没有需要更新的字段');
    }

    const [result] = await this.database.query<ResultSetHeader>(
      `UPDATE copy_text SET ${sets.join(', ')} WHERE id = ?`,
      [...params, id],
    );
    if (result.affectedRows === 0) {
      throw new NotFoundException(`文案 ${id} 不存在`);
    }
    return this.getById(id);
  }

  async remove(id: number): Promise<{ deleted: true }> {
    const row = await this.findRow(id);
    if (!row) throw new NotFoundException(`文案 ${id} 不存在`);

    await this.database.query('DELETE FROM copy_text WHERE id = ?', [id]);

    // 该生成记录下已经没有其他版本时才清理，保留审计主线
    const [remaining] = await this.database.query<CopyRow[]>(
      'SELECT id FROM copy_text WHERE generation_id = ?',
      [row.generationId ?? 0],
    );
    if (remaining.length === 0 && row.generationId) {
      await this.database.query('DELETE FROM generation WHERE id = ?', [row.generationId]);
    }
    return { deleted: true };
  }

  private async findRow(id: number): Promise<CopyRow | null> {
    const [rows] = await this.database.query<CopyRow[]>(
      `SELECT ${SELECT_COLUMNS}, ct.generation_id AS generationId ${FROM_CLAUSE} WHERE ct.id = ?`,
      [id],
    );
    return rows[0] ?? null;
  }

  /** 优先用前端传来的商品 id，否则按「商品名 + 账号」反查；查不到就存空，靠 generation.product_name 兜底 */
  private async resolveProductId(
    rawProductId: number | undefined,
    productName: string,
    userId: number | null,
  ): Promise<number | null> {
    if (Number.isInteger(rawProductId) && Number(rawProductId) > 0) {
      return Number(rawProductId);
    }
    if (!userId) return null;
    const [rows] = await this.database.query<Array<RowDataPacket & { id: number }>>(
      'SELECT id FROM product WHERE name = ? AND user_id = ? LIMIT 1',
      [productName, userId],
    );
    return rows[0]?.id ?? null;
  }

  private async insertGeneration(input: {
    productId: number | null;
    userId: number | null;
    productName: string;
    platform: string;
    language: string;
    copyType: string;
    status: string;
    blockReason?: string | null;
  }): Promise<number> {
    const [result] = await this.database.query<ResultSetHeader>(
      `INSERT INTO generation
        (product_id, user_id, product_name, platform, language, copy_type, status, block_reason)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        input.productId,
        input.userId,
        input.productName,
        input.platform,
        input.language,
        input.copyType,
        input.status,
        input.blockReason ?? null,
      ],
    );
    return result.insertId;
  }

  private async insertCopyText(
    generationId: number,
    input: {
      copyType: string;
      status: CopyStatus;
      score: number;
      keywords?: string[];
      target: CopyBlocks;
      zh: CopyBlocks;
    },
  ): Promise<number> {
    const targetBullets = this.cleanList(input.target.bullets).slice(0, BULLET_COLUMNS.length);
    const [result] = await this.database.query<ResultSetHeader>(
      `INSERT INTO copy_text (${COPY_INSERT_COLUMNS.join(', ')})
       VALUES (${COPY_INSERT_COLUMNS.map(() => '?').join(', ')})`,
      [
        generationId,
        1,
        input.copyType,
        input.status,
        this.normalizeScore(input.score),
        this.joinKeywords(input.keywords),
        input.target.title ?? '',
        input.target.highlight ?? '',
        ...this.padBullets(targetBullets),
        input.target.description ?? '',
        input.target.backendTerms ?? '',
        input.zh.title ?? '',
        input.zh.highlight ?? '',
        JSON.stringify(this.cleanList(input.zh.bullets)),
        input.zh.description ?? '',
        input.zh.backendTerms ?? '',
      ],
    );
    return result.insertId;
  }

  private validate(dto: CreateCopyDto) {
    if (!dto.productName?.trim()) {
      throw new BadRequestException('商品名不能为空');
    }
    if (!AI_PLATFORMS.includes(dto.platform as (typeof AI_PLATFORMS)[number])) {
      throw new BadRequestException(`平台必须是：${AI_PLATFORMS.join(' / ')}`);
    }
    if (!AI_COPY_TYPES.includes(dto.copyType as (typeof AI_COPY_TYPES)[number])) {
      throw new BadRequestException(`文案类型必须是：${AI_COPY_TYPES.join(' / ')}`);
    }
    if (dto.language !== undefined && !LANGUAGE_LABELS.includes(dto.language)) {
      throw new BadRequestException(
        `语种必须是：${LANGUAGE_LABELS.join(' / ')}`,
      );
    }
    const hasContent =
      (dto.titleTarget ?? '').trim() !== '' ||
      this.cleanList(dto.bulletsTarget).length > 0 ||
      (dto.descriptionTarget ?? '').trim() !== '';
    if (!hasContent) {
      throw new BadRequestException('文案内容不能为空');
    }
    if (dto.bulletsTarget !== undefined && !Array.isArray(dto.bulletsTarget)) {
      throw new BadRequestException('bulletsTarget 必须是字符串数组');
    }
    if (dto.bulletsZh !== undefined && !Array.isArray(dto.bulletsZh)) {
      throw new BadRequestException('bulletsZh 必须是字符串数组');
    }
  }

  private normalizeScore(score: number | undefined): number {
    if (score === undefined) return 0;
    if (!Number.isInteger(score) || score < 0 || score > 100) {
      throw new BadRequestException('score 必须是 0-100 的整数');
    }
    return score;
  }

  private cleanList(values: unknown): string[] {
    if (!Array.isArray(values)) return [];
    return values
      .map((item) => (typeof item === 'string' ? item.trim() : ''))
      .filter(Boolean);
  }

  private padBullets(bullets: string[]): Array<string | null> {
    return BULLET_COLUMNS.map((_, index) => bullets[index] ?? null);
  }

  private joinKeywords(keywords: unknown): string | null {
    const list = this.cleanList(keywords);
    return list.length > 0 ? list.join(', ') : null;
  }

  private parseJsonList(value: unknown): string[] {
    if (typeof value === 'string') {
      try {
        return this.cleanList(JSON.parse(value));
      } catch {
        return [];
      }
    }
    return this.cleanList(value);
  }

  private mapRow(row: CopyRow): CopyItem {
    return {
      id: row.id,
      userId: row.userId,
      productId: row.productId,
      productName: row.productName,
      platform: row.platform,
      copyType: row.copyType,
      language: row.language,
      keywords: row.keywords
        ? row.keywords.split(',').map((item) => item.trim()).filter(Boolean)
        : [],
      titleTarget: row.titleTarget ?? '',
      highlightTarget: row.highlightTarget ?? '',
      bulletsTarget: this.parseJsonList(row.bulletsTarget),
      descriptionTarget: row.descriptionTarget ?? '',
      backendTermsTarget: row.backendTermsTarget ?? '',
      titleZh: row.titleZh ?? '',
      highlightZh: row.highlightZh ?? '',
      bulletsZh: this.parseJsonList(row.bulletsZh),
      descriptionZh: row.descriptionZh ?? '',
      backendTermsZh: row.backendTermsZh ?? '',
      score: row.score,
      status: row.status,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }
}
