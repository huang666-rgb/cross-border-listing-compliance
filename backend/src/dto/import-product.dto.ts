import {
  IsArray,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  ArrayMaxSize,
  ArrayMinSize,
  Validate,
  ValidatorConstraint,
  ValidatorConstraintInterface,
  ValidationArguments,
} from 'class-validator';

/** 商品品类（取自库中现有数据 + 早期规划清单） */
export const PRODUCT_CATEGORIES = [
  '头盔',
  '尾灯',
  '大灯',
  '链条',
  '牙盘',
  '护杠',
  '后货架',
  '脚踏',
  '排气管',
  '风挡',
  '后视镜',
  '水箱护网',
] as const;

/** 认证白名单：只认这些法定写法全称 */
export const CERT_WHITELIST = [
  'ECE 22.06',
  'ECE 22.05',
  'DOT',
  'E-mark',
  'TÜV',
  'ABE',
  'CCC',
  'JASO AN-1',
] as const;

/** 需要强制声明认证的安全件品类（库中无 is_safety_part 列，按品类判定） */
export const SAFETY_CATEGORIES = ['头盔'] as const;

function normalizeCert(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9.]/g, '');
}

/** 按前缀重合度猜测用户想填的白名单认证；匹配度不足 0.5 则返回 null */
export function suggestCert(raw: string): string | null {
  const input = normalizeCert(raw);
  if (input === '') return null;

  let best: string | null = null;
  let bestScore = 0;

  for (const cert of CERT_WHITELIST) {
    const target = normalizeCert(cert);
    let score = 0;

    if (input.includes(target) || target.includes(input)) {
      score = 1;
    } else {
      let common = 0;
      while (
        common < input.length &&
        common < target.length &&
        input[common] === target[common]
      ) {
        common += 1;
      }
      score = common / Math.max(input.length, target.length);
    }

    if (score > bestScore) {
      bestScore = score;
      best = cert;
    }
  }

  return bestScore >= 0.5 ? best : null;
}

/** 把 "ECE 22.06; DOT" 这类人话拆成单值数组 */
function splitCertText(value: string): string[] {
  return value
    .split(/[;；,，]/)
    .map((item) => item.trim())
    .filter((item) => item !== '');
}

@ValidatorConstraint({ name: 'certWhitelist', async: false })
export class CertWhitelistConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    if (value === undefined || value === null || value === '') return true;
    if (typeof value !== 'string') return false;

    return splitCertText(value).every((part) =>
      CERT_WHITELIST.some((cert) => cert.toLowerCase() === part.toLowerCase()),
    );
  }

  defaultMessage(args: ValidationArguments): string {
    const raw = typeof args.value === 'string' ? args.value : '';
    const invalid =
      splitCertText(raw).find(
        (part) => !CERT_WHITELIST.some((cert) => cert.toLowerCase() === part.toLowerCase()),
      ) ?? raw;

    const guess = suggestCert(invalid);
    if (guess) {
      return `认证「${invalid}」不在字典，你是想填「${guess}」吗？`;
    }

    return `认证「${invalid}」不在字典，可选值：${CERT_WHITELIST.join(' / ')}`;
  }
}

/** 装饰器：认证必须命中白名单，否则给出猜测建议 */
export function CertWhitelist(): PropertyDecorator {
  return Validate(CertWhitelistConstraint);
}

/**
 * Excel 行导入入参，字段与 `product` 表列一一对应。
 * 卖点在此处按数组接收（3~5 条），落库时用 toProductColumns 拼成 `;` 分隔字符串。
 */
export class ImportProductDto {
  @IsString()
  @IsNotEmpty({ message: '商品名不能为空' })
  @MaxLength(100, { message: '商品名不能超过 100 字符' })
  name: string;

  @IsOptional()
  @IsIn(PRODUCT_CATEGORIES, {
    message: `品类必须是：${PRODUCT_CATEGORIES.join(' / ')}`,
  })
  category?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50, { message: '品牌不能超过 50 字符' })
  brand?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50, { message: '材质不能超过 50 字符' })
  material?: string;

  @IsArray({ message: '卖点必须是数组' })
  @ArrayMinSize(3, { message: '卖点至少 3 条' })
  @ArrayMaxSize(5, { message: '卖点最多 5 条' })
  @IsString({ each: true, message: '每条卖点必须是文本' })
  sellingPoints: string[];

  @IsOptional()
  @IsString()
  @MaxLength(100, { message: '适配车型不能超过 100 字符' })
  fitment?: string;

  @IsOptional()
  @CertWhitelist()
  @MaxLength(50, { message: '认证不能超过 50 字符' })
  cert?: string;
}

/** DTO → product 表可直接写入的列值 */
export function toProductColumns(dto: ImportProductDto) {
  return {
    name: dto.name.trim(),
    category: dto.category ?? null,
    brand: dto.brand?.trim() || null,
    material: dto.material?.trim() || null,
    sellingPoint: dto.sellingPoints.map((item) => item.trim()).join(';'),
    fitment: dto.fitment?.trim() || null,
    cert: dto.cert?.trim() || null,
  };
}

/**
 * 跨字段业务校验：安全件（头盔）必须声明认证。
 * @returns 错误文案；通过则返回 null
 */
export function validateSafetyCert(dto: ImportProductDto): string | null {
  const isSafetyPart = SAFETY_CATEGORIES.some((item) => item === dto.category);
  if (!isSafetyPart) return null;

  if (!dto.cert || splitCertText(dto.cert).length === 0) {
    return '安全件必须声明认证，否则系统将拒绝生成任何认证表述（可留空后继续，但会阻断导出）';
  }

  return null;
}
