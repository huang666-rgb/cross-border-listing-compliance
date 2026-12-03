import { Injectable } from '@nestjs/common';
import {
  BACKEND_FIELD_PHRASES,
  BANNED_WORDS,
  CERT_BAD_PHRASES,
  CJK_PATTERN,
  FITMENT_DECL_PHRASES,
  FITMENT_LEAD_PHRASES,
  HEAD_CIRCUMFERENCE_HINTS,
  KEYWORD_MAX_PER_FIELD,
  KEYWORD_MAX_TOTAL,
  LOAD_IMPLY_PHRASES,
  LOAD_RATING_CATEGORIES,
  LOAD_RATING_PATTERN,
  NO_RIDER_DISCLAIMER_PATTERNS,
  PIECE_UNITS_RECOMMENDED,
  PLATFORM_RULES,
  SAFETY_CATEGORIES_FOR_FITMENT,
  SET_PIECE_PATTERN,
  STRONG_VAGUE_QUALIFIERS,
  TITLE_PIECE_HINTS,
  TITLE_STOP_WORDS,
  TITLE_STRUCTURE_HINT,
  TITLE_SYNONYM_GROUPS,
  TITLE_WORD_MAX,
  UNSUPPORTED_PERFORMANCE_CLAIMS,
  UNSUPPORTED_SAFETY_CLAIMS,
  VEHICLE_BRANDS,
  VEHICLE_MODEL_PATTERN,
  WEAK_VAGUE_QUALIFIERS,
  type PlatformRule,
} from '../ai/prompts/rules.js';
import { CERT_WHITELIST } from '../dto/import-product.dto.js';
import type { CheckCopyDto } from './compliance.dto.js';
import type { CheckCopyResult, ComplianceIssue, ComplianceStats } from './compliance.types.js';

const utf8Encoder = new TextEncoder();

function utf8Bytes(text: string): number {
  return utf8Encoder.encode(text).length;
}

/** 英文/数字按词边界匹配，中文退化为子串匹配（与 AiService 保持一致） */
function containsWord(text: string, word: string): boolean {
  if (/^[a-z0-9\s-]+$/i.test(word)) {
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`\\b${escaped}\\b`, 'i').test(text);
  }
  return text.includes(word);
}

function countWord(text: string, word: string): number {
  if (!word) return 0;
  const lowerText = text.toLowerCase();
  const lowerWord = word.toLowerCase();
  if (/^[a-z0-9\s-]+$/i.test(lowerWord)) {
    const escaped = lowerWord.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return (lowerText.match(new RegExp(`\\b${escaped}\\b`, 'g')) ?? []).length;
  }
  return lowerText.split(lowerWord).length - 1;
}

/** 归一化：判断后台搜索词是否被整段复制进正文 */
function normalizeForMatch(text: string): string {
  return text
    .toLowerCase()
    .replace(/[,，、|/;；]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

interface Field {
  name: string;
  text: string;
}

@Injectable()
export class ComplianceService {
  check(dto: CheckCopyDto): CheckCopyResult {
    const rule = PLATFORM_RULES[dto.platform];
    const isSafetyPart = SAFETY_CATEGORIES_FOR_FITMENT.some(
      (item) => item === (dto.category ?? '').trim(),
    );

    const title = dto.title ?? '';
    const highlight = dto.highlight ?? '';
    const bullets = dto.bullets ?? [];
    const description = dto.description ?? '';
    const backendTerms = dto.backendTerms ?? '';
    const keywords = (dto.keywords ?? []).map((item) => item.trim()).filter(Boolean);
    const declaredCerts = (dto.certs ?? [])
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean);

    const fields: Field[] = [
      { name: '标题', text: title },
      { name: '一句话卖点', text: highlight },
      ...bullets.map((text, index) => ({ name: `第 ${index + 1} 条卖点`, text })),
      { name: '详情', text: description },
    ].filter((field) => field.text.trim() !== '');

    const issues: ComplianceIssue[] = [];
    const pass = (category: string, field: string, detail: string) =>
      issues.push({ level: 'pass', category, field, detail, suggestion: '无需修改' });
    const error = (category: string, field: string, detail: string, suggestion: string) =>
      issues.push({ level: 'error', category, field, detail, suggestion });
    const warning = (category: string, field: string, detail: string, suggestion: string) =>
      issues.push({ level: 'warning', category, field, detail, suggestion });

    // 1. 字数与条数（硬限制）
    this.checkLengths(
      { title, highlight, bullets, description, backendTerms },
      rule,
      error,
      pass,
    );

    // 2. 标题结构（品牌在首位 / 同义词堆积 / 重复词）
    if (title) {
      this.checkTitleStructure(title, dto.brand ?? '', error, pass);
    }

    // 3. 品牌位规范（中文品牌名不得占品牌位 / Brand 字段须为备案英文名）
    this.checkBrandSlot(dto.brand ?? '', title, dto.platform, error, warning, pass);

    // 4. 件数表述（1 Set 用于单件商品即不实）
    if (title) {
      this.checkPieceCount(title, dto.pieceCount, dto.platform, error, warning, pass);
    }

    // 5. 字段内容规则
    for (const field of fields) {
      const lower = field.text.toLowerCase();
      this.checkWordRules(field, lower, keywords, declaredCerts, isSafetyPart, error, pass);
      this.checkClaims(field, lower, error, pass);
      if (isSafetyPart) {
        this.checkSafetyRules(field, lower, error, pass);
      }
    }

    // 6. 后台信息泄漏
    this.checkBackendLeak(fields, backendTerms, error, pass);

    // 7. 头盔按头围适配（缺失提示）
    if (isSafetyPart) {
      this.checkHeadCircumference(fields, warning, pass);
    }

    // 8. 承重类目：数字载重上限 + 禁止坐人免责语
    this.checkLoadRating(fields, dto.category ?? '', error, warning, pass);

    // 9. 非安全件：标题出现车型代号必须显式声明适配关系
    if (!isSafetyPart) {
      this.checkFitmentDeclaration(fields, dto.brand ?? '', warning, pass);
    }

    // 汇总
    const errors = issues.filter((item) => item.level === 'error').length;
    const warnings = issues.filter((item) => item.level === 'warning').length;
    const passes = issues.filter((item) => item.level === 'pass').length;
    const checked = errors + warnings + passes;

    const stats: ComplianceStats = {
      titleChars: title.length,
      highlightChars: highlight.length,
      bulletsChars: bullets.map((item) => item.length),
      descriptionChars: description.length,
      backendBytes: utf8Bytes(backendTerms),
      titleMax: rule.titleMax,
      highlightMax: rule.highlightMax,
      bulletLenMax: rule.bulletLenMax,
      bulletMax: rule.bulletMax,
      descMax: rule.descMax,
      backendBytesMax: rule.backendTermsBytesMax,
    };

    return {
      passed: errors === 0,
      score: checked === 0 ? 100 : Math.round((passes / checked) * 100),
      issues,
      stats,
      summary: { errors, warnings, passes, isSafetyPart },
    };
  }

  private checkLengths(
    content: {
      title: string;
      highlight: string;
      bullets: string[];
      description: string;
      backendTerms: string;
    },
    rule: PlatformRule,
    error: (c: string, f: string, d: string, s: string) => void,
    pass: (c: string, f: string, d: string) => void,
  ) {
    const { title, highlight, bullets, description, backendTerms } = content;
    if (title.length > rule.titleMax) {
      error('字数超限', '标题', `${title.length} 字符，超出上限 ${rule.titleMax}`, '压缩标题至上限内');
    } else {
      pass('字数合规', '标题', `${title.length}/${rule.titleMax} 字符`);
    }
    if (highlight.length > rule.highlightMax) {
      error(
        '字数超限',
        '一句话卖点',
        `${highlight.length} 字符，超出上限 ${rule.highlightMax}`,
        '压缩卖点至上限内',
      );
    } else if (highlight) {
      pass('字数合规', '一句话卖点', `${highlight.length}/${rule.highlightMax} 字符`);
    }
    bullets.forEach((text, index) => {
      if (text.length > rule.bulletLenMax) {
        error(
          '字数超限',
          `第 ${index + 1} 条卖点`,
          `${text.length} 字符，超出上限 ${rule.bulletLenMax}`,
          '压缩该条卖点至上限内',
        );
      } else {
        pass('字数合规', `第 ${index + 1} 条卖点`, `${text.length}/${rule.bulletLenMax} 字符`);
      }
    });
    if (bullets.length > 0 && bullets.length !== rule.bulletMax) {
      error(
        '卖点条数',
        '卖点',
        `当前 ${bullets.length} 条，平台要求 ${rule.bulletMax} 条`,
        `调整为 ${rule.bulletMax} 条`,
      );
    }
    if (description.length > rule.descMax) {
      error(
        '字数超限',
        '详情',
        `${description.length} 字符，超出上限 ${rule.descMax}`,
        '压缩详情至上限内',
      );
    } else if (description) {
      pass('字数合规', '详情', `${description.length}/${rule.descMax} 字符`);
    }
    const bytes = utf8Bytes(backendTerms);
    if (bytes > rule.backendTermsBytesMax) {
      error(
        '字数超限',
        '后台搜索词',
        `${bytes} 字节，超出上限 ${rule.backendTermsBytesMax}`,
        '精简后台搜索词至上限内（按 UTF-8 字节计）',
      );
    } else if (backendTerms) {
      pass('字数合规', '后台搜索词', `${bytes}/${rule.backendTermsBytesMax} 字节`);
    }
  }

  private checkWordRules(
    field: Field,
    lower: string,
    keywords: string[],
    declaredCerts: string[],
    isSafetyPart: boolean,
    error: (c: string, f: string, d: string, s: string) => void,
    pass: (c: string, f: string, d: string) => void,
  ) {
    const banned = BANNED_WORDS.filter((word) => containsWord(lower, word));
    if (banned.length) {
      error('高风险词', field.name, `出现「${banned.join('、')}」`, '改写该句，去掉风险词且保持原意');
    }

    const badCert = CERT_BAD_PHRASES.filter((word) => containsWord(lower, word));
    if (badCert.length) {
      error(
        '认证违规',
        field.name,
        `出现未持证表述「${badCert.join('、')}」`,
        '删除该认证宣称，只保留已持有的法定全称',
      );
    }

    const overClaim = CERT_WHITELIST.filter(
      (cert) =>
        !declaredCerts.includes(cert.toLowerCase()) &&
        containsWord(lower, cert.toLowerCase()),
    );
    if (overClaim.length) {
      error(
        '认证违规',
        field.name,
        `提及未声明认证「${overClaim.join('、')}」`,
        '若确已持有请补入商品认证字段，否则删除该宣称',
      );
    }

    // 安全件（头盔）禁止任何车型品牌名；非安全件由 checkFitmentDeclaration 判断是否合法适配声明
    if (isSafetyPart) {
      const brands = VEHICLE_BRANDS.filter((word) => containsWord(lower, word));
      if (brands.length) {
        error(
          '商标风险',
          field.name,
          `出现车型品牌名「${brands.join('、')}」`,
          '删除品牌名；头盔类目不应出现任何车型适配表述',
        );
      }
    }

    for (const keyword of keywords) {
      const times = countWord(field.text, keyword);
      if (times > KEYWORD_MAX_PER_FIELD) {
        error(
          '关键词堆砌',
          field.name,
          `「${keyword}」在本字段出现 ${times} 次`,
          `只保留 1 次，全篇合计不超过 ${KEYWORD_MAX_TOTAL} 次`,
        );
      }
    }

    if (keywords.length) {
      pass('规则已检查', field.name, '商标 / 认证 / 风险词 / 堆砌');
    }
  }

  /** 头盔专项：车型代码适配 + 无证据安全宣称 */
  private checkSafetyRules(
    field: Field,
    lower: string,
    error: (c: string, f: string, d: string, s: string) => void,
    pass: (c: string, f: string, d: string) => void,
  ) {
    VEHICLE_MODEL_PATTERN.lastIndex = 0;
    const modelHits = [...field.text.matchAll(VEHICLE_MODEL_PATTERN)].map((item) => item[0]);
    if (modelHits.length) {
      const hasLead = FITMENT_LEAD_PHRASES.some((phrase) => containsWord(lower, phrase));
      error(
        '安全件适配错误',
        field.name,
        `出现车型代码「${[...new Set(modelHits)].join('、')}」${hasLead ? '并伴随适配引导词' : ''}`,
        '头盔按头围 / 尺码适配，删除全部车型代码与适配表述，改用头围尺码信息',
      );
    }

    if (modelHits.length === 0) {
      pass('安全件专项', field.name, '未发现车型代码适配表述');
    }
  }

  private checkBackendLeak(
    fields: Field[],
    backendTerms: string,
    error: (c: string, f: string, d: string, s: string) => void,
    pass: (c: string, f: string, d: string) => void,
  ) {
    const backend = normalizeForMatch(backendTerms);
    const tokenCount = backend ? backend.split(' ').length : 0;
    let leaked = false;
    for (const field of fields) {
      if (tokenCount >= 3 && normalizeForMatch(field.text).includes(backend)) {
        error('后台信息泄漏', field.name, '出现后台搜索词原文', '删除，后台搜索词仅用于后台检索');
        leaked = true;
      }
      const phrases = BACKEND_FIELD_PHRASES.filter((phrase) =>
        containsWord(field.text.toLowerCase(), phrase),
      );
      if (phrases.length) {
        error(
          '后台信息泄漏',
          field.name,
          `出现后台字段措辞「${phrases.join('、')}」`,
          '删除该内容，不写入买家可见正文',
        );
        leaked = true;
      }
    }
    if (!leaked) {
      pass('后台字段隔离', '正文', '未发现后台搜索词或字段措辞泄漏');
    }
  }

  /**
   * 标题结构：品牌 + 产品类型 + 属性 + 件数 + 型号。
   * 品牌不在首位即不合规；车型代码占首位既违规又带商标风险。
   */
  private checkTitleStructure(
    title: string,
    brand: string,
    error: (c: string, f: string, d: string, s: string) => void,
    pass: (c: string, f: string, d: string) => void,
  ) {
    const trimmed = title.trim();
    const lower = trimmed.toLowerCase();
    const firstToken = lower.split(/[\s]+/)[0] ?? '';
    const brandNorm = brand.trim().toLowerCase();

    // 品牌位：素材里给了品牌，但标题不是以品牌开头
    if (brandNorm) {
      if (!lower.startsWith(brandNorm)) {
        error(
          '标题结构',
          '标题',
          `标题未以品牌「${brand.trim()}」开头，不符合「${TITLE_STRUCTURE_HINT}」`,
          `把品牌移到标题最前面，例如：${brand.trim()} ${trimmed}`,
        );
      } else {
        pass('标题结构', '标题', '品牌位于首位');
      }
    }

    // 车型代码占首位：既是结构错误，也可能占用品牌位构成商标风险
    // 用非全局副本匹配，避免全局正则 lastIndex 状态影响后续判断
    const modelMatcher = new RegExp(VEHICLE_MODEL_PATTERN.source, 'i');
    const firstModelMatch = modelMatcher.exec(firstToken);
    if (firstModelMatch) {
      const model = firstModelMatch[0];
      error(
        '标题结构',
        '标题',
        `标题以车型代码「${model}」开头，占用品牌位；${model} 常为他厂商标，存在侵权风险`,
        `改为「品牌 + 产品类型 + 属性 + 件数 + 型号」结构，车型代码只能放到型号 / 适配位置`,
      );
    }

    // 同义词堆砌：同一组出现 2 个及以上
    for (const group of TITLE_SYNONYM_GROUPS) {
      const hits = group.filter((word) => containsWord(lower, word));
      if (hits.length >= 2) {
        error(
          '标题冗余',
          '标题',
          `同义词堆砌「${hits.join(' / ')}」，同一商品只保留一个叫法`,
          `标题用最少信息描述商品，从「${hits.join('」「')}」中只留一个`,
        );
      }
    }

    // 实词重复超过上限
    const words = lower
      .replace(/[^a-z0-9\s-]/g, ' ')
      .split(/\s+/)
      .filter((word) => word.length > 2 && !TITLE_STOP_WORDS.has(word));
    const freq = new Map<string, number>();
    for (const word of words) {
      freq.set(word, (freq.get(word) ?? 0) + 1);
    }
    const repeated = [...freq.entries()].filter(([, times]) => times > TITLE_WORD_MAX);
    if (repeated.length) {
      error(
        '标题冗余',
        '标题',
        `同一词重复过多：${repeated.map(([word, times]) => `${word}×${times}`).join('、')}`,
        `标题内每个词最多出现 ${TITLE_WORD_MAX} 次，删掉重复表达`,
      );
    }

    if (repeated.length === 0) {
      pass('标题冗余', '标题', '未发现同义词堆砌或超限重复词');
    }
  }

  /** 无证据的绩效 / 耐用性宣称 + 模糊限定词（通用，不限品类） */
  private checkClaims(
    field: Field,
    lower: string,
    error: (c: string, f: string, d: string, s: string) => void,
    pass: (c: string, f: string, d: string) => void,
  ) {
    const claimWords = [...new Set([...UNSUPPORTED_PERFORMANCE_CLAIMS, ...UNSUPPORTED_SAFETY_CLAIMS])];
    const claims = claimWords.filter((word) => containsWord(lower, word));
    const strongVague = STRONG_VAGUE_QUALIFIERS.filter((word) => containsWord(lower, word));
    const weakVague = WEAK_VAGUE_QUALIFIERS.filter((word) => containsWord(lower, word));

    if (claims.length) {
      const vagueSuffix = weakVague.length ? `，并搭配模糊限定词「${weakVague.join('、')}」` : '';
      error(
        '无证据宣称',
        field.name,
        `出现绩效 / 耐用性宣称「${claims.join('、')}」${vagueSuffix}`,
        '必须能提供测试报告（盐雾 / 耐磨 / 冲击等）佐证；无法举证就删除，改为可验证的结构或材质描述',
      );
    }

    if (strongVague.length) {
      error(
        '夸大用语',
        field.name,
        `出现强模糊限定词「${strongVague.join('、')}」`,
        '删除，改为具体可验证的规格或材质表述',
      );
    }

    if (claims.length === 0 && strongVague.length === 0) {
      pass('宣称合规', field.name, '未发现无证据宣称或强模糊限定词');
    }
  }

  /**
   * 品牌位规范：美站 Brand 字段与标题品牌位都必须是备案英文（拉丁字母）品牌名。
   * 中文名挂品牌位会导致配件记录匹配不上 ASIN，Part Finder 不给曝光。
   */
  private checkBrandSlot(
    brand: string,
    title: string,
    platform: string,
    error: (c: string, f: string, d: string, s: string) => void,
    warning: (c: string, f: string, d: string, s: string) => void,
    pass: (c: string, f: string, d: string) => void,
  ) {
    const brandText = brand.trim();
    const titleText = title.trim();
    // 判断是否为拉丁字母稿：避免把日语（含汉字）标题误判成「中文品牌占品牌位」
    const cjkCount = (titleText.match(/[\u3400-\u4dbf\u4e00-\u9fff]/g) ?? []).length;
    const latinCount = (titleText.match(/[A-Za-z]/g) ?? []).length;
    const isLatinListing = titleText === '' || latinCount >= cjkCount;

    if (!brandText) {
      if (platform === '亚马逊') {
        warning(
          '品牌位',
          '品牌',
          '未提供品牌名，无法校验品牌位与备案名是否一致',
          '填写备案英文品牌名（须与 ACES / Auto Care 的 4 字符品牌代码一致）',
        );
      }
    } else if (CJK_PATTERN.test(brandText)) {
      if (platform === '亚马逊' && isLatinListing) {
        error(
          '品牌位',
          '品牌',
          `品牌「${brandText}」为中文名，美站 Brand 字段须与备案英文品牌名一致，并与 ACES / Auto Care 分配的 4 字符品牌代码对应`,
          `换成备案英文名（如 LONCIN），中文名只放包装与说明书；品牌代码不一致会导致 Part Finder 匹配不到 ASIN`,
        );
      } else {
        warning(
          '品牌位',
          '品牌',
          `品牌「${brandText}」为中文名`,
          '英文站请使用备案英文名；中文名只放包装与说明书',
        );
      }
    } else {
      pass('品牌位', '品牌', '品牌为英文名，需与备案名及 ACES 4 字符品牌代码保持一致');
    }

    if (!titleText) return;

    // 标题首位出现中文：品牌位语言不合规
    const firstToken = titleText.split(/\s+/)[0] ?? '';
    if (platform === '亚马逊' && CJK_PATTERN.test(firstToken) && isLatinListing) {
      const shown = firstToken.length > 12 ? `${firstToken.slice(0, 12)}…` : firstToken;
      error(
        '品牌位',
        '标题',
        `标题以中文「${shown}」开头，品牌位必须是英文品牌名`,
        '改用备案英文品牌名开头，中文品牌名移到包装与说明书',
      );
    }
  }

  /**
   * 件数表述：亚马逊官方件数写法是 Pack / Piece / PCS。
   * Set 在买家认知里是「成套多件」，单件商品写 1 Set 属规格表述不实。
   */
  private checkPieceCount(
    title: string,
    pieceCount: number | undefined,
    platform: string,
    error: (c: string, f: string, d: string, s: string) => void,
    warning: (c: string, f: string, d: string, s: string) => void,
    pass: (c: string, f: string, d: string) => void,
  ) {
    const lower = title.toLowerCase();
    const setHits = [...title.matchAll(new RegExp(SET_PIECE_PATTERN.source, 'gi'))].map((hit) =>
      hit[0].trim(),
    );

    if (setHits.length > 0) {
      const first = setHits[0];
      const digits = first.replace(/[^\d]/g, '');
      const number = digits === '' ? 1 : Number(digits);

      if (pieceCount === 1) {
        error(
          '件数表述',
          '标题',
          `标题写「${first}」，但商品实际只有 1 件，属规格表述不实；买家会预期收到成套多件`,
          `改为 ${PIECE_UNITS_RECOMMENDED[0]} / ${PIECE_UNITS_RECOMMENDED[1]}，或删掉件数把数量写进一句话卖点`,
        );
        return;
      }
      if (number === 1 && pieceCount === undefined) {
        error(
          '件数表述',
          '标题',
          `标题用「${first}」表示件数，Set 指成套多件，单件商品易被判描述不符`,
          `单件请写 ${PIECE_UNITS_RECOMMENDED[0]} / ${PIECE_UNITS_RECOMMENDED[1]}，或直接不写件数；确实是多件套才用 ${PIECE_UNITS_RECOMMENDED[2]} 这类明确件数`,
        );
        return;
      }
      warning(
        '件数表述',
        '标题',
        `标题件数写作「${first}」`,
        `建议改成 ${PIECE_UNITS_RECOMMENDED[2]} 这类明确件数写法，减少「几件」歧义`,
      );
      return;
    }

    if (pieceCount !== undefined) {
      const matched = new RegExp(
        `\\b${pieceCount}\\s*-?\\s*(?:pack|packs|pcs|pc|piece|pieces)\\b`,
        'i',
      ).test(title);
      if (matched) {
        pass('件数表述', '标题', `件数与实际一致（${pieceCount} 件）`);
      } else {
        warning(
          '件数表述',
          '标题',
          `商品实际 ${pieceCount} 件，标题未写明对应件数`,
          `补 ${pieceCount} ${pieceCount === 1 ? 'Pack' : 'PCS'} 这类写法`,
        );
      }
      return;
    }

    if (platform === '亚马逊') {
      const hasPieceHint = TITLE_PIECE_HINTS.some((hint) => containsWord(lower, hint));
      if (hasPieceHint) {
        pass('件数表述', '标题', '已交代件数');
      } else {
        warning(
          '标题结构',
          '标题',
          '标题未交代件数（如 1 Pack / 2 PCS）',
          '按「品牌 + 产品类型 + 属性 + 件数 + 型号」补齐件数',
        );
      }
    }
  }

  /**
   * 承重类目专项：数字载重上限 + 禁止坐人 / 载客免责语，两条缺一不可。
   * 暗示加固筋、分散载荷却不给数字，等于把举证责任留给买家。
   */
  private checkLoadRating(
    fields: Field[],
    category: string,
    error: (c: string, f: string, d: string, s: string) => void,
    warning: (c: string, f: string, d: string, s: string) => void,
    pass: (c: string, f: string, d: string) => void,
  ) {
    if (fields.length === 0) return;

    const allText = fields.map((field) => field.text).join(' ');
    const lower = allText.toLowerCase();
    const isLoadCategory = LOAD_RATING_CATEGORIES.some((item) => item === category.trim());
    const hasNumber = LOAD_RATING_PATTERN.test(allText);
    const implyHits = [...new Set(LOAD_IMPLY_PHRASES.filter((word) => containsWord(lower, word)))];

    if (!isLoadCategory) {
      if (implyHits.length > 0 && !hasNumber) {
        warning(
          '无证据宣称',
          '正文',
          `出现「${implyHits.join('、')}」暗示承载能力，但全篇没有数字载重上限`,
          '补实测载重数字，或改成可验证的结构描述',
        );
      }
      return;
    }

    if (hasNumber) {
      pass('载重标注', '正文', '已给出数字载重上限');
    } else {
      error(
        '载重信息缺失',
        '正文',
        implyHits.length > 0
          ? `出现「${implyHits.join('、')}」这类暗示承载的表述，但全篇没有数字载重上限`
          : '全篇没有数字载重上限',
        '补「Max load X kg / Y lb」这类实测数字（以实物与检测结果为准，不得编造），不要用加固筋 / 分散载荷代替数字',
      );
    }

    const hasDisclaimer = NO_RIDER_DISCLAIMER_PATTERNS.some((pattern) => pattern.test(allText));
    if (hasDisclaimer) {
      pass('载客免责', '正文', '已写明禁止坐人或禁止载客');
    } else {
      error(
        '载客免责缺失',
        '正文',
        '未写禁止坐人 / 禁止载客免责语，这是承重类目退货与索赔的高发点',
        '补「Never sit or stand on the rack. Not for use with a passenger.」对应语种写法',
      );
    }
  }

  private checkHeadCircumference(
    fields: Field[],
    warning: (c: string, f: string, d: string, s: string) => void,
    pass: (c: string, f: string, d: string) => void,
  ) {
    const allText = fields.map((field) => field.text).join(' ').toLowerCase();
    const hasHint = HEAD_CIRCUMFERENCE_HINTS.some((hint) => containsWord(allText, hint));
    if (!hasHint) {
      warning(
        '尺码信息缺失',
        '正文',
        '头盔文案未发现头围 / 尺码信息',
        '补充头围范围（cm）与尺码表，这是头盔的正确适配依据',
      );
    } else {
      pass('尺码信息', '正文', '已包含头围 / 尺码表述');
    }
  }

  /**
   * 配件通用规则：标题出现车型代号时，必须有 for / compatible with 等显式适配声明。
   * 头盔等安全件禁止按车型适配，走 checkSafetyRules，这里不处理。
   * 只检查标题——卖点里写了 "designed for" 不能替标题背书，标题本身仍会被读成品牌自造车型。
   */
  private checkFitmentDeclaration(
    fields: Field[],
    brand: string,
    warning: (c: string, f: string, d: string, s: string) => void,
    pass: (c: string, f: string, d: string) => void,
  ) {
    const allText = fields.map((field) => field.text).join(' ');
    const title = fields.find((field) => field.name === '标题')?.text ?? '';
    const titleLower = title.toLowerCase();

    VEHICLE_MODEL_PATTERN.lastIndex = 0;
    const models = [...new Set([...allText.matchAll(VEHICLE_MODEL_PATTERN)].map((m) => m[0]))];
    if (models.length === 0) {
      pass('适配声明', '正文', '未出现车型代号，无需适配声明');
      return;
    }

    const titleHasModel = models.some((model) => containsWord(title, model));
    const titleHasLead = FITMENT_DECL_PHRASES.some((phrase) => containsWord(titleLower, phrase));
    if (titleHasModel && !titleHasLead) {
      const example = brand ? `for ${brand} ${models[0]}` : `for ${models[0]}`;
      warning(
        '适配声明',
        '标题',
        `标题出现车型代号「${models.join('、')}」但无适配引导词，会被读成品牌自造该车型`,
        `改为「${example}」这类显式适配写法，并在后台填写车型适配表`,
      );
      return;
    }
    pass('适配声明', '标题', `车型「${models.join('、')}」已有显式适配声明`);
  }
}
