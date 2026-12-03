import { Injectable } from '@nestjs/common';
import type { RowDataPacket } from 'mysql2';
import { DatabaseService } from '../database/database.service.js';

interface TotalsRow extends RowDataPacket {
  totalCopies: number;
  adoptedCount: number;
  monthCount: number;
  languageCount: number;
}

interface TrendRow extends RowDataPacket {
  date: string;
  count: number;
}

interface LanguageRow extends RowDataPacket {
  language: string;
  count: number;
}

export interface DashboardSummary {
  monthCount: number;
  totalCopies: number;
  languageCount: number;
  adoptionRate: number;
  trend: Array<{ date: string; label: string; count: number }>;
  languages: Array<{ language: string; count: number }>;
}

@Injectable()
export class DashboardService {
  constructor(private readonly database: DatabaseService) {}

  async summary(userId: number): Promise<DashboardSummary> {
    // 文案正文在 copy_text，账号与语种在 generation，需 JOIN 后统计
    const [totalsRows] = await this.database.query<TotalsRow[]>(
      `SELECT
         COUNT(*) AS totalCopies,
         COALESCE(SUM(CASE WHEN ct.status = 'adopted' THEN 1 ELSE 0 END), 0) AS adoptedCount,
         COALESCE(SUM(CASE WHEN ct.created_at >= DATE_FORMAT(CURDATE(), '%Y-%m-01') THEN 1 ELSE 0 END), 0) AS monthCount,
         COUNT(DISTINCT g.language) AS languageCount
       FROM copy_text ct
       JOIN generation g ON g.id = ct.generation_id
       WHERE g.user_id = ?`,
      [userId],
    );
    const totals = totalsRows[0] ?? {
      totalCopies: 0,
      adoptedCount: 0,
      monthCount: 0,
      languageCount: 0,
    };

    const [trendRows] = await this.database.query<TrendRow[]>(
      `SELECT DATE_FORMAT(ct.created_at, '%Y-%m-%d') AS date, COUNT(*) AS count
       FROM copy_text ct
       JOIN generation g ON g.id = ct.generation_id
       WHERE g.user_id = ? AND ct.created_at >= DATE_SUB(CURDATE(), INTERVAL 6 DAY)
       GROUP BY DATE_FORMAT(ct.created_at, '%Y-%m-%d')`,
      [userId],
    );
    const counts = new Map(trendRows.map((row) => [row.date, Number(row.count)]));

    const trend: DashboardSummary['trend'] = [];
    for (let offset = 6; offset >= 0; offset -= 1) {
      const date = new Date();
      date.setHours(0, 0, 0, 0);
      date.setDate(date.getDate() - offset);
      const key = this.formatDate(date);
      trend.push({
        date: key,
        label: key.slice(5),
        count: counts.get(key) ?? 0,
      });
    }

    const [languageRows] = await this.database.query<LanguageRow[]>(
      `SELECT g.language AS language, COUNT(*) AS count
       FROM copy_text ct
       JOIN generation g ON g.id = ct.generation_id
       WHERE g.user_id = ? AND g.language IS NOT NULL AND g.language <> ''
       GROUP BY g.language ORDER BY count DESC`,
      [userId],
    );

    const totalCopies = Number(totals.totalCopies);
    const adoptedCount = Number(totals.adoptedCount);
    const monthCount = Number(totals.monthCount);
    const languageCount = Number(totals.languageCount);
    const adoptionRate =
      totalCopies > 0 ? Math.round((adoptedCount / totalCopies) * 1000) / 10 : 0;

    return {
      monthCount,
      totalCopies,
      languageCount,
      adoptionRate,
      trend,
      languages: languageRows.map((row) => ({
        language: row.language,
        count: Number(row.count),
      })),
    };
  }

  private formatDate(date: Date): string {
    const pad = (value: number) => String(value).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }
}
