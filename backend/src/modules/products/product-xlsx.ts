import { BadRequestException } from '@nestjs/common';
import * as XLSX from 'xlsx';
import { CERT_WHITELIST, suggestCert } from '../../dto/import-product.dto.js';
import type { BatchImportError } from './product.types.js';

/** 导入模板固定列顺序：模板列顺序不能乱，前端预览解析也依赖该顺序 */
const TEMPLATE_HEADERS = ['商品名', '品类', '品牌', '材质', '卖点', '适配车型', '认证'] as const;

export interface ImportProductRow {
  /** Excel 行号（第 1 行为表头，数据从第 2 行开始） */
  row: number;
  name: string;
  category: string;
  brand: string;
  material: string;
  sellingPoints: string[];
  fitment: string;
  cert: string;
}

export interface ImportParseResult {
  rows: ImportProductRow[];
  errors: BatchImportError[];
}

function toCellText(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value).trim();
}

function toWorkbookBuffer(workbook: XLSX.WorkBook): Buffer {
  return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

export function buildTemplateBuffer(): Buffer {
  const rows: string[][] = [
    [...TEMPLATE_HEADERS],
    [
      'CB650R 后货架',
      '后货架',
      '隆鑫',
      '6061-T6铝合金',
      '免切割快拆;承重15kg;磨砂黑',
      'CB650R;CBR650R 2019-2023',
      '',
    ],
    [
      'CG125 后视镜',
      '后视镜',
      '宗申',
      'ABS+铝合金',
      '10mm正牙;原装位;视野加宽20%',
      'CG125 2005-2015',
      '',
    ],
  ];

  const worksheet = XLSX.utils.aoa_to_sheet(rows);
  worksheet['!cols'] = [
    { wch: 26 },
    { wch: 12 },
    { wch: 14 },
    { wch: 18 },
    { wch: 38 },
    { wch: 28 },
    { wch: 14 },
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, '商品导入');
  return toWorkbookBuffer(workbook);
}

/** 认证值必须在白名单内；不在时给出猜测建议 */
function checkCert(cert: string): string | null {
  if (cert === '') return null;
  const parts = cert
    .split(/[;；,，]/)
    .map((item) => item.trim())
    .filter((item) => item !== '');

  for (const part of parts) {
    const hit = CERT_WHITELIST.some((item) => item.toLowerCase() === part.toLowerCase());
    if (hit) continue;

    const guess = suggestCert(part);
    return guess
      ? `认证「${part}」不在字典，你是想填「${guess}」吗？`
      : `认证「${part}」不在字典，可选值：${CERT_WHITELIST.join(' / ')}`;
  }

  return null;
}

/** 解析导入文件：第一行为表头，按 0..6 固定列映射；逐行校验并收集错误 */
export function parseImportBuffer(buffer: Buffer): ImportParseResult {
  if (buffer.length === 0) {
    throw new BadRequestException('文件为空，请选择有效的 .xlsx 文件');
  }

  const workbook = XLSX.read(buffer, { type: 'buffer' });
  const sheetName = workbook.SheetNames[0];
  const worksheet = sheetName ? workbook.Sheets[sheetName] : undefined;
  if (!sheetName || !worksheet) {
    throw new BadRequestException('文件缺少工作表，请使用下载的导入模板');
  }

  const rawRows = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
    header: 1,
    blankrows: true,
    defval: '',
  });
  if (rawRows.length === 0) {
    throw new BadRequestException('文件为空，未读取到任何内容');
  }

  const headerRow = (rawRows[0] ?? []).map(toCellText);
  const invalidHeader = TEMPLATE_HEADERS.some((title, index) => headerRow[index] !== title);
  if (invalidHeader) {
    throw new BadRequestException(
      `表头不符合模板（列顺序：${TEMPLATE_HEADERS.join(' | ')}），请先下载最新导入模板`,
    );
  }

  const rows: ImportProductRow[] = [];
  const errors: BatchImportError[] = [];

  rawRows.slice(1).forEach((rawRow, index) => {
    const rowNumber = index + 2;
    const cells = (rawRow ?? []) as unknown[];

    const hasValue = cells.some((cell) => toCellText(cell) !== '');
    if (!hasValue) return;

    const name = toCellText(cells[0]);
    if (name === '') {
      errors.push({ row: rowNumber, reason: '商品名不能为空' });
      return;
    }
    if (name.length > 100) {
      errors.push({ row: rowNumber, reason: '商品名不能超过 100 字符' });
      return;
    }

    const cert = toCellText(cells[6]);
    const certError = checkCert(cert);
    if (certError) {
      errors.push({ row: rowNumber, reason: certError });
      return;
    }

    const sellingPoints = toCellText(cells[4])
      .split(/[;；,，、]/)
      .map((item) => item.trim())
      .filter((item) => item !== '');

    if (sellingPoints.length < 3 || sellingPoints.length > 5) {
      errors.push({ row: rowNumber, reason: '卖点需要 3~5 条（用分号分隔）' });
      return;
    }

    rows.push({
      row: rowNumber,
      name,
      category: toCellText(cells[1]),
      brand: toCellText(cells[2]),
      material: toCellText(cells[3]),
      sellingPoints,
      fitment: toCellText(cells[5]),
      cert,
    });
  });

  return { rows, errors };
}
