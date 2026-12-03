import {
  BadGatewayException,
  BadRequestException,
  GatewayTimeoutException,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AI_COPY_TYPES,
  AI_LANGUAGE_LABELS,
  AI_LANGUAGE_NAMES,
  AI_LANGUAGES,
  AI_PLATFORMS,
  type AiCopyType,
  type AiLanguage,
  type AiPlatform,
  type FixCopyDto,
  type GenerateCopyDto,
  type RecommendKeywordsDto,
  type RewriteCopyDto,
} from './ai.dto.js';
import type {
  CopyContent,
  CopyViolation,
  FixCopyResult,
  GenerateCopyResult,
  RecommendKeywordsResult,
  RewriteCopyResult,
} from './ai.types.js';
import { CERT_WHITELIST } from '../dto/import-product.dto.js';

import {
  BACKEND_FIELD_PHRASES,
  BANNED_WORDS,
  CERT_BAD_PHRASES,
  CJK_PATTERN,
  FITMENT_LEAD_PHRASES,
  KEYWORD_MAX_PER_FIELD,
  KEYWORD_MAX_TOTAL,
  KEYWORD_TOKEN_COVERAGE,
  LOAD_IMPLY_PHRASES,
  LOAD_RATING_CATEGORIES,
  LOAD_RATING_PATTERN,
  NO_RIDER_DISCLAIMER_PATTERNS,
  PLATFORM_RULES,
  RECOMMEND_KEYWORD_COUNT,
  SAFETY_CATEGORIES_FOR_FITMENT,
  SET_PIECE_PATTERN,
  TITLE_STOP_WORDS,
  TITLE_SYNONYM_GROUPS,
  TITLE_WORD_MAX,
  UNSUPPORTED_PERFORMANCE_CLAIMS,
  UNSUPPORTED_SAFETY_CLAIMS,
  VEHICLE_BRANDS,
  VEHICLE_MODEL_PATTERN,
  WEAK_VAGUE_QUALIFIERS,
  type PlatformRule,
} from './prompts/rules.js';
import {
  GENERATE_SYSTEM_PROMPT,
  buildGeneratePrompt,
} from './prompts/generate.prompt.js';
import {
  REWRITE_SYSTEM_PROMPT,
  buildRewritePrompt,
} from './prompts/rewrite.prompt.js';
import {
  KEYWORD_SYSTEM_PROMPT,
  buildKeywordPrompt,
} from './prompts/keywords.prompt.js';
import { FIX_SYSTEM_PROMPT, buildFixPrompt } from './prompts/fix.prompt.js';

const utf8Encoder = new TextEncoder();

function utf8Bytes(text: string): number {
  return utf8Encoder.encode(text).length;
}

/**
 * 词命中判断：英文/数字词按词边界匹配，避免 secure 命中 cure、accurate 命中 rate；
 * 中文等无空格语言退化为子串匹配。
 */
function containsWord(text: string, word: string): boolean {
  if (/^[a-z0-9\s-]+$/i.test(word)) {
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`\\b${escaped}\\b`, 'i').test(text);
  }
  return text.includes(word);
}

/** 关键词出现次数：英文按词边界计数，中文按子串计数 */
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

/**
 * 找出「词1, 词2, 词3」这种仅靠分隔符相连的关键词罗列。
 * 至少 3 个关键词、中间只有分隔符和空格才算堆砌，避免误伤正常句子。
 */
function findKeywordRun(text: string, keywords: string[]): string | null {
  const usable = keywords
    .map((item) => item.trim())
    .filter((item) => item.length > 1)
    .map((item) => item.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (usable.length < 3) return null;
  const alternation = usable.sort((a, b) => b.length - a.length).join('|');
  const pattern = new RegExp(
    `(?:${alternation})(?:\\s*[,，、|/;；]\\s*(?:${alternation})){2,}`,
    'i',
  );
  const hit = pattern.exec(text);
  return hit ? hit[0].trim() : null;
}

/** 归一化文本，用于判断后台搜索词是否被整段复制进正文 */
function normalizeForMatch(text: string): string {
  return text
    .toLowerCase()
    .replace(/[,，、|/;；]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** 统计词元覆盖率时忽略的连接词 */
const KEYWORD_STOP_WORDS = new Set(['for', 'with', 'and', 'the', 'of', 'to', 'on', 'in', 'a', 'an']);

/** 把关键词拆成词元：长尾短语按空格、连字符、斜杠拆开 */
function keywordTokens(keyword: string): string[] {
  return keyword
    .toLowerCase()
    .split(/[\s\-/]+/)
    .map((token) => token.trim())
    .filter((token) => token !== '' && !KEYWORD_STOP_WORDS.has(token));
}

/**
 * 关键词是否已自然融入：整串原样出现直接算覆盖；
 * 长尾短语允许拆开使用，词元命中率达到阈值即可（如 abs eps motorcycle helmet 分散在句中）。
 */
function isKeywordCovered(text: string, keyword: string): boolean {
  if (containsWord(text, keyword)) return true;
  const tokens = keywordTokens(keyword);
  if (tokens.length <= 1) return false;
  const hit = tokens.filter((token) => containsWord(text, token)).length;
  return hit / tokens.length >= KEYWORD_TOKEN_COVERAGE;
}

/** 买家可见的各个字段，附带用于报错与修正指令的中文名 */
function bodyFields(target: CopyContent): Array<{ name: string; text: string }> {
  return [
    { name: '标题', text: target.title },
    { name: '一句话卖点', text: target.highlight },
    ...target.bullets.map((text, index) => ({ name: `第 ${index + 1} 条卖点`, text })),
    { name: '详情', text: target.description },
  ].filter((field) => field.text.trim() !== '');
}

interface ChatCompletionResponse {
  model?: string;
  choices?: Array<{ message?: { content?: string } }>;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
  };
}

@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);

  constructor(private readonly configService: ConfigService) {}

  async generate(dto: GenerateCopyDto): Promise<GenerateCopyResult> {
    this.validateRequest(dto);
    const targetLanguage: AiLanguage = dto.targetLanguage ?? 'en';

    const apiKey = this.configService.get<string>('AI_API_KEY')?.trim();
    if (!apiKey) {
      throw new ServiceUnavailableException(
        '未配置 AI_API_KEY，请在后端 .env 中填写 DeepSeek API Key 后重启',
      );
    }

    const baseUrl = (
      this.configService.get<string>('AI_BASE_URL') ?? 'https://api.deepseek.com'
    ).replace(/\/+$/, '');
    const model = this.configService.get<string>('AI_MODEL') ?? 'deepseek-chat';
    const timeoutMs = Number(this.configService.get<string>('AI_TIMEOUT_MS') ?? 60000);
    const keywords = dto.keywords?.map((item) => item.trim()).filter(Boolean) ?? [];

    const startedAt = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model,
          temperature: 0.7,
          // 德/法文比英文更长，1500 会在整套文案时截断 JSON，故放宽上限
          max_tokens: 2600,
          response_format: { type: 'json_object' },
          messages: [
            {
              role: 'system',
              content: GENERATE_SYSTEM_PROMPT,
            },
            {
              role: 'user',
              content: buildGeneratePrompt(dto, keywords, targetLanguage),
            },
          ],
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const detail = (await response.text()).slice(0, 200);
        this.logger.error(`AI 服务返回 ${response.status}: ${detail}`);
        throw new BadGatewayException(
          `AI 服务返回 ${response.status}：${detail || '无响应内容'}`,
        );
      }

      const payload = (await response.json()) as ChatCompletionResponse;
      const content = payload.choices?.[0]?.message?.content;
      if (!content) {
        throw new BadGatewayException('AI 未返回文案内容，请重试');
      }

      const parsed = this.parseContent(content, targetLanguage);
      const cropped = this.cropByType(parsed, dto.copyType);
      // 用未裁剪的 backendTerms 校验，避免按文案类型裁剪后丢掉后台搜索词、漏掉泄漏检测
      this.assertNoBackendLeak(
        { ...cropped.target, backendTerms: parsed.target.backendTerms },
        '生成结果',
      );
      const warnings = this.validateCopy(cropped, dto, keywords);

      return {
        zh: cropped.zh,
        target: cropped.target,
        targetLanguage,
        warnings,
        meta: {
          model: payload.model ?? model,
          latencyMs: Date.now() - startedAt,
          promptTokens: payload.usage?.prompt_tokens,
          completionTokens: payload.usage?.completion_tokens,
        },
      };
    } catch (error) {
      if (controller.signal.aborted) {
        throw new GatewayTimeoutException(`AI 生成超时（${timeoutMs}ms），请重试`);
      }
      if (
        error instanceof BadGatewayException ||
        error instanceof BadRequestException ||
        error instanceof ServiceUnavailableException ||
        error instanceof GatewayTimeoutException ||
        error instanceof UnprocessableEntityException
      ) {
        throw error;
      }
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.error(`调用 AI 服务失败：${reason}`);
      throw new BadGatewayException('无法连接 AI 服务，请检查 AI_BASE_URL 和网络');
    } finally {
      clearTimeout(timer);
    }
  }

  async recommendKeywords(dto: RecommendKeywordsDto): Promise<RecommendKeywordsResult> {
    this.validateKeywordRequest(dto);
    const targetLanguage: AiLanguage = dto.targetLanguage ?? 'en';

    const apiKey = this.configService.get<string>('AI_API_KEY')?.trim();
    if (!apiKey) {
      throw new ServiceUnavailableException(
        '未配置 AI_API_KEY，请在后端 .env 中填写 DeepSeek API Key 后重启',
      );
    }

    const baseUrl = (
      this.configService.get<string>('AI_BASE_URL') ?? 'https://api.deepseek.com'
    ).replace(/\/+$/, '');
    const model = this.configService.get<string>('AI_MODEL') ?? 'deepseek-chat';
    const timeoutMs = Number(this.configService.get<string>('AI_TIMEOUT_MS') ?? 60000);

    const startedAt = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model,
          temperature: 0.3,
          max_tokens: 200,
          response_format: { type: 'json_object' },
          messages: [
            {
              role: 'system',
              content: KEYWORD_SYSTEM_PROMPT,
            },
            { role: 'user', content: buildKeywordPrompt(dto, targetLanguage) },
          ],
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const detail = (await response.text()).slice(0, 200);
        this.logger.error(`AI 关键词服务返回 ${response.status}: ${detail}`);
        throw new BadGatewayException(
          `AI 服务返回 ${response.status}：${detail || '无响应内容'}`,
        );
      }

      const payload = (await response.json()) as ChatCompletionResponse;
      const content = payload.choices?.[0]?.message?.content;
      if (!content) {
        throw new BadGatewayException('AI 未返回关键词内容，请重试');
      }

      const keywords = this.parseKeywords(content);
      if (keywords.length < RECOMMEND_KEYWORD_COUNT) {
        throw new BadGatewayException('AI 推荐的关键词不足 3 个，请补全商品资料后重试');
      }

      return {
        keywords,
        meta: {
          model: payload.model ?? model,
          latencyMs: Date.now() - startedAt,
          promptTokens: payload.usage?.prompt_tokens,
          completionTokens: payload.usage?.completion_tokens,
        },
      };
    } catch (error) {
      if (controller.signal.aborted) {
        throw new GatewayTimeoutException(`AI 推荐超时（${timeoutMs}ms），请重试`);
      }
      if (
        error instanceof BadGatewayException ||
        error instanceof BadRequestException ||
        error instanceof ServiceUnavailableException ||
        error instanceof GatewayTimeoutException ||
        error instanceof UnprocessableEntityException
      ) {
        throw error;
      }
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.error(`调用 AI 关键词服务失败：${reason}`);
      throw new BadGatewayException('无法连接 AI 服务，请检查 AI_BASE_URL 和网络');
    } finally {
      clearTimeout(timer);
    }
  }

  private validateKeywordRequest(dto: RecommendKeywordsDto) {
    const productName = dto.productName?.trim();
    if (!productName) {
      throw new BadRequestException('商品名不能为空');
    }
    if (productName.length > 100) {
      throw new BadRequestException('商品名不能超过 100 个字符');
    }
    if (!AI_PLATFORMS.includes(dto.platform)) {
      throw new BadRequestException(`平台必须是：${AI_PLATFORMS.join(' / ')}`);
    }
    if (dto.targetLanguage && !AI_LANGUAGES.includes(dto.targetLanguage)) {
      throw new BadRequestException(
        `目标语种必须是：${AI_LANGUAGES.join(' / ')}（英语 / 德语 / 日语 / 法语）`,
      );
    }
  }

  private parseKeywords(content: string): string[] {
    const cleaned = content
      .replace(/```json/gi, '')
      .replace(/```/g, '')
      .trim();
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start < 0 || end <= start) {
      throw new BadGatewayException('AI 返回的关键词不是合法 JSON，请重试');
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(cleaned.slice(start, end + 1));
    } catch {
      throw new BadGatewayException('AI 返回的关键词不是合法 JSON，请重试');
    }

    const record = this.asRecord(parsed);
    const raw = record?.keywords;
    if (!Array.isArray(raw)) {
      throw new BadGatewayException('AI 返回结构缺少 keywords 数组，请重试');
    }

    const seen = new Set<string>();
    const result: string[] = [];
    for (const item of raw) {
      if (typeof item !== 'string') continue;
      const keyword = item.replace(/\s+/g, ' ').trim().toLowerCase();
      if (keyword.length < 2 || keyword.length > 60) continue;
      if (!/^[\p{L}\p{N}][\p{L}\p{N} \-'&+./]*$/u.test(keyword)) continue;
      if (BANNED_WORDS.some((word) => keyword.includes(word))) continue;
      if (seen.has(keyword)) continue;
      seen.add(keyword);
      result.push(keyword);
    }
    return result.slice(0, RECOMMEND_KEYWORD_COUNT);
  }

  private validateRequest(dto: GenerateCopyDto) {
    const productName = dto.productName?.trim();
    if (!productName) {
      throw new BadRequestException('商品名不能为空');
    }
    if (productName.length > 100) {
      throw new BadRequestException('商品名不能超过 100 个字符');
    }
    if (!AI_PLATFORMS.includes(dto.platform)) {
      throw new BadRequestException(`平台必须是：${AI_PLATFORMS.join(' / ')}`);
    }
    if (!AI_COPY_TYPES.includes(dto.copyType)) {
      throw new BadRequestException(`文案类型必须是：${AI_COPY_TYPES.join(' / ')}`);
    }
    if (dto.keywords && !Array.isArray(dto.keywords)) {
      throw new BadRequestException('keywords 必须是字符串数组');
    }
    if (dto.keywords && dto.keywords.length > 10) {
      throw new BadRequestException(
        `关键词最多 10 个，当前 ${dto.keywords.length} 个（多个词请用逗号分隔，短语内的空格不要逗号隔开）`,
      );
    }
    if (dto.targetLanguage && !AI_LANGUAGES.includes(dto.targetLanguage)) {
      throw new BadRequestException(
        `目标语种必须是：${AI_LANGUAGES.join(' / ')}（英语 / 德语 / 日语 / 法语）`,
      );
    }
  }

  async rewrite(dto: RewriteCopyDto): Promise<RewriteCopyResult> {
    this.validateRewriteRequest(dto);
    const targetLanguage: AiLanguage = dto.targetLanguage;

    const apiKey = this.configService.get<string>('AI_API_KEY')?.trim();
    if (!apiKey) {
      throw new ServiceUnavailableException(
        '未配置 AI_API_KEY，请在后端 .env 中填写 DeepSeek API Key 后重启',
      );
    }

    const baseUrl = (
      this.configService.get<string>('AI_BASE_URL') ?? 'https://api.deepseek.com'
    ).replace(/\/+$/, '');
    const model = this.configService.get<string>('AI_MODEL') ?? 'deepseek-chat';
    const timeoutMs = Number(this.configService.get<string>('AI_TIMEOUT_MS') ?? 60000);

    const startedAt = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model,
          temperature: 0.6,
          max_tokens: 2600,
          response_format: { type: 'json_object' },
          messages: [
            {
              role: 'system',
              content: REWRITE_SYSTEM_PROMPT,
            },
            { role: 'user', content: buildRewritePrompt(dto) },
          ],
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const detail = (await response.text()).slice(0, 200);
        this.logger.error(`AI 重写返回 ${response.status}: ${detail}`);
        throw new BadGatewayException(
          `AI 服务返回 ${response.status}：${detail || '无响应内容'}`,
        );
      }

      const payload = (await response.json()) as ChatCompletionResponse;
      const content = payload.choices?.[0]?.message?.content;
      if (!content) {
        throw new BadGatewayException('AI 未返回重写结果，请重试');
      }

      const parsed = this.parseContent(content, targetLanguage);
      this.validateRewriteResult(parsed, dto);

      return {
        zh: parsed.zh,
        target: parsed.target,
        targetLanguage,
        meta: {
          model: payload.model ?? model,
          latencyMs: Date.now() - startedAt,
          promptTokens: payload.usage?.prompt_tokens,
          completionTokens: payload.usage?.completion_tokens,
        },
      };
    } catch (error) {
      if (controller.signal.aborted) {
        throw new GatewayTimeoutException(`AI 重写超时（${timeoutMs}ms），请重试`);
      }
      if (
        error instanceof BadGatewayException ||
        error instanceof BadRequestException ||
        error instanceof ServiceUnavailableException ||
        error instanceof GatewayTimeoutException ||
        error instanceof UnprocessableEntityException
      ) {
        throw error;
      }
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.error(`调用 AI 重写失败：${reason}`);
      throw new BadGatewayException('无法连接 AI 服务，请检查 AI_BASE_URL 和网络');
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * 合规修正：先按平台规则自动检测违规项，再让模型逐项修正；
   * 没有违规项时不调用模型，直接返回原文案。
   */
  async fix(dto: FixCopyDto): Promise<FixCopyResult> {
    this.validateFixRequest(dto);
    const targetLanguage: AiLanguage = dto.targetLanguage;
    const current = {
      zh: this.readDtoContent(dto, 'zh'),
      target: this.readDtoContent(dto, 'target'),
    };

    const violations = this.collectViolations(current.target, dto);
    if (violations.length === 0) {
      return {
        ...current,
        targetLanguage,
        violations,
        revisionNote: '自检未发现违规项，无需修正',
        meta: { model: 'rule-check', latencyMs: 0 },
      };
    }

    let prompt = buildFixPrompt(dto, current, violations);
    let reply = await this.requestChatCompletion(FIX_SYSTEM_PROMPT, prompt, {
      temperature: 0.2,
      maxTokens: 2600,
    });
    let parsed = this.parseContent(reply.content, targetLanguage);
    let remaining: CopyViolation[] = [];

    // 模型一次没改干净时，把剩余违规项回灌再修一次
    for (let attempt = 0; attempt < 2; attempt += 1) {
      if (!parsed.target.title && parsed.target.bullets.length === 0 && !parsed.target.description) {
        throw new BadGatewayException('AI 未返回修正结果，请重试');
      }

      remaining = this.collectViolations(parsed.target, dto);
      // 只剩关键词次数这类主观项时不再拦截，改为随结果提示
      const blocking = remaining.filter((item) => item.category !== '关键词堆砌');
      if (blocking.length === 0) break;

      const summary = blocking
        .slice(0, 3)
        .map((item) => `${item.category}（${item.field}）`)
        .join('、');
      if (attempt === 1) {
        throw new UnprocessableEntityException(
          `修正后仍有 ${blocking.length} 项违规：${summary}，请重试`,
        );
      }

      const feedback = blocking
        .map((item) => `- [${item.category}] ${item.field}：${item.instruction}`)
        .join('\n');
      prompt = `${buildFixPrompt(dto, current, violations)}\n\n上一版修正结果仍存在以下违规，必须逐条消除后重新输出完整 JSON：\n${feedback}`;
      reply = await this.requestChatCompletion(FIX_SYSTEM_PROMPT, prompt, {
        temperature: 0.1,
        maxTokens: 2600,
      });
      parsed = this.parseContent(reply.content, targetLanguage);
    }

    return {
      zh: parsed.zh,
      target: parsed.target,
      targetLanguage,
      violations,
      warnings: remaining
        .filter((item) => item.category === '关键词堆砌')
        .map((item) => `${item.field}：${item.instruction}`),
      revisionNote: parsed.revisionNote || `已修正 ${violations.length} 项违规`,
      meta: {
        model: reply.model,
        latencyMs: reply.latencyMs,
        promptTokens: reply.promptTokens,
        completionTokens: reply.completionTokens,
      },
    };
  }

  private validateFixRequest(dto: FixCopyDto) {
    if (!dto.productName?.trim()) {
      throw new BadRequestException('商品名不能为空');
    }
    if (!AI_PLATFORMS.includes(dto.platform)) {
      throw new BadRequestException(`平台必须是：${AI_PLATFORMS.join(' / ')}`);
    }
    if (!AI_COPY_TYPES.includes(dto.copyType)) {
      throw new BadRequestException(`文案类型必须是：${AI_COPY_TYPES.join(' / ')}`);
    }
    if (!AI_LANGUAGES.includes(dto.targetLanguage)) {
      throw new BadRequestException(
        `目标语种必须是：${AI_LANGUAGES.join(' / ')}（英语 / 德语 / 日语 / 法语）`,
      );
    }
    if (dto.bulletsTarget !== undefined && !Array.isArray(dto.bulletsTarget)) {
      throw new BadRequestException('bulletsTarget 必须是字符串数组');
    }
    if (dto.bulletsZh !== undefined && !Array.isArray(dto.bulletsZh)) {
      throw new BadRequestException('bulletsZh 必须是字符串数组');
    }
    const hasContent =
      (dto.titleTarget ?? '').trim() !== '' ||
      (dto.bulletsTarget ?? []).some((item) => item.trim() !== '') ||
      (dto.descriptionTarget ?? '').trim() !== '';
    if (!hasContent) {
      throw new BadRequestException('待修正文案内容不能为空');
    }
  }

  private readDtoContent(dto: FixCopyDto, which: 'zh' | 'target'): CopyContent {
    const source =
      which === 'zh'
        ? {
            title: dto.titleZh,
            highlight: dto.highlightZh,
            bullets: dto.bulletsZh,
            description: dto.descriptionZh,
            backendTerms: dto.backendTermsZh,
          }
        : {
            title: dto.titleTarget,
            highlight: dto.highlightTarget,
            bullets: dto.bulletsTarget,
            description: dto.descriptionTarget,
            backendTerms: dto.backendTermsTarget,
          };
    return {
      title: (source.title ?? '').trim(),
      highlight: (source.highlight ?? '').trim(),
      bullets: (source.bullets ?? []).map((item) => item.trim()).filter(Boolean),
      description: (source.description ?? '').trim(),
      backendTerms: (source.backendTerms ?? '').trim(),
    };
  }

  private cleanKeywords(dto: FixCopyDto): string[] {
    return (dto.keywords ?? []).map((item) => item.trim()).filter(Boolean);
  }

  /** 按平台规则检测买家可见正文的违规项，每条都带可直接执行的修正指令 */
  private collectViolations(target: CopyContent, dto: FixCopyDto): CopyViolation[] {
    const rule = PLATFORM_RULES[dto.platform];
    const keywords = this.cleanKeywords(dto);
    const declaredCerts = (dto.certs ?? [])
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean);
    const violations: CopyViolation[] = [];
    const fields = bodyFields(target);
    const backend = normalizeForMatch(target.backendTerms);

    for (const field of fields) {
      const lower = field.text.toLowerCase();

      const banned = BANNED_WORDS.filter((word) => containsWord(lower, word));
      if (banned.length > 0) {
        violations.push({
          category: '高风险词',
          field: field.name,
          instruction: `出现风险词「${banned.join('、')}」，请改写该句去掉这些词且不改变原意`,
        });
      }

      const badCert = CERT_BAD_PHRASES.filter((word) => containsWord(lower, word));
      if (badCert.length > 0) {
        violations.push({
          category: '认证违规',
          field: field.name,
          instruction: `出现未持证认证表述「${badCert.join('、')}」，请整句删除该认证宣称`,
        });
      }

      const overClaim = CERT_WHITELIST.filter(
        (cert) =>
          !declaredCerts.includes(cert.toLowerCase()) &&
          containsWord(lower, cert.toLowerCase()),
      );
      if (overClaim.length > 0) {
        violations.push({
          category: '认证违规',
          field: field.name,
          instruction: `提及未声明的认证「${overClaim.join('、')}」，请整句删除该认证宣称`,
        });
      }

      const brands = VEHICLE_BRANDS.filter((word) => containsWord(lower, word));
      if (brands.length > 0) {
        violations.push({
          category: '车型品牌',
          field: field.name,
          instruction: `出现车型品牌名「${brands.join('、')}」，请改成车型代码或删除`,
        });
      }

      // 无证据的绩效 / 耐用性宣称（通用）
      const claimWords = [...new Set([...UNSUPPORTED_PERFORMANCE_CLAIMS, ...UNSUPPORTED_SAFETY_CLAIMS])];
      const claims = claimWords.filter((word) => containsWord(lower, word));
      if (claims.length > 0) {
        const weakVague = WEAK_VAGUE_QUALIFIERS.filter((word) => containsWord(lower, word));
        violations.push({
          category: '无证据宣称',
          field: field.name,
          instruction: `出现绩效 / 耐用性宣称「${claims.join('、')}」${
            weakVague.length ? `及模糊限定词「${weakVague.join('、')}」` : ''
          }，请删除或改为可验证的客观构造描述`,
        });
      }

      // 安全件（头盔）专项：禁止按车型适配
      if (SAFETY_CATEGORIES_FOR_FITMENT.some((item) => item === (dto.category ?? '').trim())) {
        VEHICLE_MODEL_PATTERN.lastIndex = 0;
        const models = [...field.text.matchAll(VEHICLE_MODEL_PATTERN)].map((hit) => hit[0]);
        if (models.length > 0) {
          const hasLead = FITMENT_LEAD_PHRASES.some((phrase) => containsWord(lower, phrase));
          violations.push({
            category: '安全件适配错误',
            field: field.name,
            instruction: `头盔按头围 / 尺码适配，请删除车型代码「${[...new Set(models)].join('、')}」${hasLead ? '及适配表述' : ''}，改用头围尺码信息`,
          });
        }

      }

      for (const keyword of keywords) {
        const times = countWord(field.text, keyword);
        if (times > KEYWORD_MAX_PER_FIELD) {
          violations.push({
            category: '关键词堆砌',
            field: field.name,
            instruction: `关键词「${keyword}」在本字段出现 ${times} 次，请只保留 1 次；同时全篇合计不得超过 ${KEYWORD_MAX_TOTAL} 次`,
          });
        }
      }

      const run = findKeywordRun(field.text, keywords);
      if (run) {
        violations.push({
          category: '关键词堆砌',
          field: field.name,
          instruction: `关键词被罗列成「${run}」，请拆开改写成自然句子`,
        });
      }

      if (backend && backend.split(' ').length >= 3 && normalizeForMatch(field.text).includes(backend)) {
        violations.push({
          category: '后台信息泄漏',
          field: field.name,
          instruction: '出现后台搜索词原文，请删除，后台搜索词只用于后台检索',
        });
      }

      const phrases = BACKEND_FIELD_PHRASES.filter((phrase) => containsWord(lower, phrase));
      if (phrases.length > 0) {
        violations.push({
          category: '后台信息泄漏',
          field: field.name,
          instruction: `出现后台字段措辞「${phrases.join('、')}」，请删除该内容`,
        });
      }
    }

    // 标题结构：品牌位 / 同义词堆砌 / 重复词 / 件数
    violations.push(...this.collectTitleViolations(target.title, dto));

    // 承重类目：数字载重上限 + 禁止坐人免责语
    violations.push(...this.collectLoadViolations(target, dto.category ?? ''));

    const bodyText = fields.map((field) => field.text).join(' ');
    for (const keyword of keywords) {
      const total = countWord(bodyText, keyword);
      if (total > KEYWORD_MAX_TOTAL) {
        violations.push({
          category: '关键词堆砌',
          field: '正文',
          instruction: `关键词「${keyword}」在标题、一句话卖点、卖点、详情中合计出现 ${total} 次，请删到 ${KEYWORD_MAX_TOTAL} 次以内`,
        });
      }
    }

    if (target.title.length > rule.titleMax) {
      violations.push({
        category: '字数超限',
        field: '标题',
        instruction: `当前 ${target.title.length} 字符，请压缩到 ${rule.titleMax} 字符以内`,
      });
    }
    if (target.highlight.length > rule.highlightMax) {
      violations.push({
        category: '字数超限',
        field: '一句话卖点',
        instruction: `当前 ${target.highlight.length} 字符，请压缩到 ${rule.highlightMax} 字符以内`,
      });
    }
    target.bullets.forEach((bullet, index) => {
      if (bullet.length > rule.bulletLenMax) {
        violations.push({
          category: '字数超限',
          field: `第 ${index + 1} 条卖点`,
          instruction: `当前 ${bullet.length} 字符，请压缩到 ${rule.bulletLenMax} 字符以内`,
        });
      }
    });
    if (target.description.length > rule.descMax) {
      violations.push({
        category: '字数超限',
        field: '详情',
        instruction: `当前 ${target.description.length} 字符，请压缩到 ${rule.descMax} 字符以内`,
      });
    }
    const backendBytes = utf8Bytes(target.backendTerms);
    if (backendBytes > rule.backendTermsBytesMax) {
      violations.push({
        category: '字数超限',
        field: '后台搜索词',
        instruction: `当前 ${backendBytes} 字节，请精简到 ${rule.backendTermsBytesMax} 字节以内`,
      });
    }
    if (target.bullets.length > 0 && target.bullets.length !== rule.bulletMax) {
      violations.push({
        category: '卖点条数',
        field: '卖点',
        instruction: `当前 ${target.bullets.length} 条，平台要求恰好 ${rule.bulletMax} 条，请调整`,
      });
    }

    return violations;
  }

  /** 标题结构违规：品牌不在首位、中文品牌占位、车型代码占品牌位、同义词堆砌、重复词、件数不实 */
  private collectTitleViolations(title: string, dto: FixCopyDto): CopyViolation[] {
    const text = title.trim();
    if (!text) return [];
    const lower = text.toLowerCase();
    const result: CopyViolation[] = [];
    const brand = (dto.brand ?? '').trim();
    const brandNorm = brand.toLowerCase();

    if (brandNorm && !lower.startsWith(brandNorm)) {
      result.push({
        category: '标题结构',
        field: '标题',
        instruction: `标题未以品牌「${brand}」开头，请把品牌移到最前面`,
      });
    }

    // 品牌位语言：中文品牌名不得占品牌位；日语标题本身含汉字，按是否为拉丁稿判断
    const cjkCount = (text.match(/[\u3400-\u4dbf\u4e00-\u9fff]/g) ?? []).length;
    const latinCount = (text.match(/[A-Za-z]/g) ?? []).length;
    const isLatinListing = latinCount >= cjkCount;
    if (dto.platform === '亚马逊' && isLatinListing) {
      if (brand && CJK_PATTERN.test(brand)) {
        result.push({
          category: '品牌位',
          field: '品牌',
          instruction: `品牌「${brand}」是中文名，请改用备案英文名（如 LONCIN）写入标题品牌位与 Brand 字段，中文名只保留在中文参考稿`,
        });
      }
      const firstToken = text.split(/\s+/)[0] ?? '';
      if (CJK_PATTERN.test(firstToken)) {
        const shown = firstToken.length > 12 ? `${firstToken.slice(0, 12)}…` : firstToken;
        result.push({
          category: '品牌位',
          field: '标题',
          instruction: `标题以中文「${shown}」开头，品牌位必须是英文品牌名，请换成备案英文名开头`,
        });
      }
    }

    // 件数表述：Set 指成套多件，单件商品写 1 Set 属规格不实
    const setHits = [...text.matchAll(new RegExp(SET_PIECE_PATTERN.source, 'gi'))].map((hit) =>
      hit[0].trim(),
    );
    if (setHits.length > 0) {
      const first = setHits[0];
      const digits = first.replace(/[^\d]/g, '');
      const number = digits === '' ? 1 : Number(digits);
      if (number === 1) {
        result.push({
          category: '件数表述',
          field: '标题',
          instruction: `标题用「${first}」表示件数；Set 指成套多件，单件商品请改为「1 Pack」或「1 Piece」，或直接删掉件数`,
        });
      }
    }

    const firstToken = lower.split(/\s+/)[0] ?? '';
    const modelMatcher = new RegExp(VEHICLE_MODEL_PATTERN.source, 'i');
    const firstModel = modelMatcher.exec(firstToken)?.[0];
    if (firstModel) {
      result.push({
        category: '标题结构',
        field: '标题',
        instruction: `标题以车型代码「${firstModel}」开头，占用了品牌位且有商标风险，请把品牌移到首位，车型代码只保留在型号 / 适配位置`,
      });
    }

    for (const group of TITLE_SYNONYM_GROUPS) {
      const hits = group.filter((word) => containsWord(lower, word));
      if (hits.length >= 2) {
        result.push({
          category: '标题冗余',
          field: '标题',
          instruction: `同义词堆砌「${hits.join(' / ')}」，同一商品只保留一个叫法`,
        });
      }
    }

    const words = lower
      .replace(/[^a-z0-9\s-]/g, ' ')
      .split(/\s+/)
      .filter((word) => word.length > 2 && !TITLE_STOP_WORDS.has(word));
    const freq = new Map<string, number>();
    for (const word of words) freq.set(word, (freq.get(word) ?? 0) + 1);
    const repeated = [...freq.entries()].filter(([, times]) => times > TITLE_WORD_MAX);
    if (repeated.length) {
      result.push({
        category: '标题冗余',
        field: '标题',
        instruction: `标题内重复词过多（${repeated
          .map(([word, times]) => `${word}×${times}`)
          .join('、')}），每个实词最多 ${TITLE_WORD_MAX} 次`,
      });
    }

    return result;
  }

  /**
   * 承重类目违规：数字载重上限 + 禁止坐人 / 载客免责语。
   * 缺数字时不逼模型编造，只要求删掉暗示承载的表述。
   */
  private collectLoadViolations(target: CopyContent, category: string): CopyViolation[] {
    const allText = [target.title, target.highlight, ...target.bullets, target.description].join(
      ' ',
    );
    const lower = allText.toLowerCase();
    const result: CopyViolation[] = [];
    if (!allText.trim()) return result;

    const isLoadCategory = LOAD_RATING_CATEGORIES.some((item) => item === category.trim());
    const hasNumber = LOAD_RATING_PATTERN.test(allText);
    const implyHits = [...new Set(LOAD_IMPLY_PHRASES.filter((word) => containsWord(lower, word)))];

    if (implyHits.length > 0 && !hasNumber) {
      result.push({
        category: '无证据宣称',
        field: '正文',
        instruction: `出现「${implyHits.join('、')}」暗示承载能力，但全篇没有数字载重上限；请删除这些暗示，改成素材给出的具体载重数字`,
      });
    }

    if (!isLoadCategory) return result;

    if (!hasNumber) {
      result.push({
        category: '载重信息缺失',
        field: '正文',
        instruction:
          '承重类目缺少数字载重上限：素材给出承重数值时原样写成「Max load X kg / Y lb」，未给出时不得编造数字，也不要保留文字暗示',
      });
    }

    const hasDisclaimer = NO_RIDER_DISCLAIMER_PATTERNS.some((pattern) => pattern.test(allText));
    if (!hasDisclaimer) {
      result.push({
        category: '载客免责缺失',
        field: '正文',
        instruction:
          '补充禁止坐人 / 载客免责句：Never sit or stand on the rack. Not for use with a passenger.（按目标语种翻译，写进卖点与详情）',
      });
    }

    return result;
  }

  /** 统一的 chat/completions 调用，修正链路复用 */
  private async requestChatCompletion(
    systemPrompt: string,
    userPrompt: string,
    options: { temperature: number; maxTokens: number },
  ): Promise<{
    content: string;
    model: string;
    latencyMs: number;
    promptTokens?: number;
    completionTokens?: number;
  }> {
    const apiKey = this.configService.get<string>('AI_API_KEY')?.trim();
    if (!apiKey) {
      throw new ServiceUnavailableException(
        '未配置 AI_API_KEY，请在后端 .env 中填写 DeepSeek API Key 后重启',
      );
    }

    const baseUrl = (
      this.configService.get<string>('AI_BASE_URL') ?? 'https://api.deepseek.com'
    ).replace(/\/+$/, '');
    const model = this.configService.get<string>('AI_MODEL') ?? 'deepseek-chat';
    const timeoutMs = Number(this.configService.get<string>('AI_TIMEOUT_MS') ?? 60000);

    const startedAt = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model,
          temperature: options.temperature,
          max_tokens: options.maxTokens,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const detail = (await response.text()).slice(0, 200);
        this.logger.error(`AI 修正返回 ${response.status}: ${detail}`);
        throw new BadGatewayException(
          `AI 服务返回 ${response.status}：${detail || '无响应内容'}`,
        );
      }

      const payload = (await response.json()) as ChatCompletionResponse;
      const content = payload.choices?.[0]?.message?.content;
      if (!content) {
        throw new BadGatewayException('AI 未返回内容，请重试');
      }

      return {
        content,
        model: payload.model ?? model,
        latencyMs: Date.now() - startedAt,
        promptTokens: payload.usage?.prompt_tokens,
        completionTokens: payload.usage?.completion_tokens,
      };
    } catch (error) {
      if (controller.signal.aborted) {
        throw new GatewayTimeoutException(`AI 修正超时（${timeoutMs}ms），请重试`);
      }
      if (
        error instanceof BadGatewayException ||
        error instanceof BadRequestException ||
        error instanceof ServiceUnavailableException ||
        error instanceof GatewayTimeoutException ||
        error instanceof UnprocessableEntityException
      ) {
        throw error;
      }
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.error(`调用 AI 修正服务失败：${reason}`);
      throw new BadGatewayException('无法连接 AI 服务，请检查 AI_BASE_URL 和网络');
    } finally {
      clearTimeout(timer);
    }
  }

  private validateRewriteRequest(dto: RewriteCopyDto) {
    if (!dto.productName?.trim()) {
      throw new BadRequestException('商品名不能为空');
    }
    if (!AI_PLATFORMS.includes(dto.platform)) {
      throw new BadRequestException(`平台必须是：${AI_PLATFORMS.join(' / ')}`);
    }
    if (!AI_COPY_TYPES.includes(dto.copyType)) {
      throw new BadRequestException(`文案类型必须是：${AI_COPY_TYPES.join(' / ')}`);
    }
    if (!AI_LANGUAGES.includes(dto.targetLanguage)) {
      throw new BadRequestException(
        `目标语种必须是：${AI_LANGUAGES.join(' / ')}（英语 / 德语 / 日语 / 法语）`,
      );
    }

    const instructions = (dto.instructions ?? []).map((item) => item.trim()).filter(Boolean);
    if (instructions.length > 4) {
      throw new BadRequestException('快捷指令最多 4 条');
    }
    if ((dto.note ?? '').length > 500) {
      throw new BadRequestException('补充说明不能超过 500 字');
    }
    if (instructions.length === 0 && !(dto.note ?? '').trim()) {
      throw new BadRequestException('请至少选择一条快捷指令或填写补充说明');
    }

    const hasContent =
      dto.titleTarget?.trim() ||
      (dto.bulletsTarget ?? []).some((item) => item.trim()) ||
      dto.descriptionTarget?.trim();
    if (!hasContent) {
      throw new BadRequestException('待重写文案内容不能为空');
    }
  }

  private validateRewriteResult(
    content: { zh: CopyContent; target: CopyContent },
    dto: RewriteCopyDto,
  ) {
    const rule = PLATFORM_RULES[dto.platform];
    const target = content.target;

    if (!target.title && target.bullets.length === 0 && !target.description) {
      throw new BadGatewayException('AI 未返回重写内容，请重试');
    }
    if (target.bullets.length > 0 && target.bullets.length !== rule.bulletMax) {
      throw new UnprocessableEntityException(
        `重写后卖点 ${target.bullets.length} 条，平台要求恰好 ${rule.bulletMax} 条，请重试`,
      );
    }

    const fullText = [target.title, ...target.bullets, target.description].join(' ').toLowerCase();
    const hitWords = BANNED_WORDS.filter((word) => containsWord(fullText, word));
    if (hitWords.length > 0) {
      throw new UnprocessableEntityException(
        `重写结果命中风险词：${hitWords.join('、')}，请调整指令后重试`,
      );
    }

    this.assertCompliance(target, rule, '重写结果', dto.category);
    // 重写没有关键词入参，只校验后台搜索词是否被写进买家可见正文
    this.assertNoBackendLeak(target, '重写结果');
  }

  /** 字数、认证措辞、车型品牌词的统一硬校验 */
  private assertCompliance(
    target: CopyContent,
    rule: PlatformRule,
    scene: string,
    category?: string,
  ) {
    const fail = (message: string): never => {
      throw new UnprocessableEntityException(`${scene}${message}，请重试或调整参数`);
    };

    if (target.title && target.title.length > rule.titleMax) {
      fail(`标题 ${target.title.length} 字符，超过平台上限 ${rule.titleMax} 字符`);
    }
    if (target.highlight && target.highlight.length > rule.highlightMax) {
      fail(`一句话卖点 ${target.highlight.length} 字符，超过平台上限 ${rule.highlightMax} 字符`);
    }
    target.bullets.forEach((bullet, index) => {
      if (bullet.length > rule.bulletLenMax) {
        fail(`第 ${index + 1} 条卖点 ${bullet.length} 字符，超过上限 ${rule.bulletLenMax} 字符`);
      }
    });
    if (target.description && target.description.length > rule.descMax) {
      fail(`详情 ${target.description.length} 字符，超过平台上限 ${rule.descMax} 字符`);
    }
    if (target.backendTerms) {
      const bytes = utf8Bytes(target.backendTerms);
      if (bytes > rule.backendTermsBytesMax) {
        fail(`后台搜索词 ${bytes} 字节，超过平台上限 ${rule.backendTermsBytesMax} 字节`);
      }
    }

    const allText = [
      target.title,
      target.highlight,
      ...target.bullets,
      target.description,
      target.backendTerms,
    ]
      .join(' ')
      .toLowerCase();

    const brandHits = VEHICLE_BRANDS.filter((word) => containsWord(allText, word));
    if (brandHits.length > 0) {
      fail(`出现车型品牌名（${brandHits.join('、')}），只能写 CB650R 这类车型代码`);
    }

    const certHits = CERT_BAD_PHRASES.filter((word) => containsWord(allText, word));
    if (certHits.length > 0) {
      fail(`出现未持证认证措辞（${certHits.join('、')}），只能原样使用已声明的认证全称`);
    }

    // 标题以车型代码开头：占用品牌位，且有商标风险，命中即拦截
    const titleFirstToken = (target.title ?? '').trim().toLowerCase().split(/\s+/)[0] ?? '';
    const titleModelMatcher = new RegExp(VEHICLE_MODEL_PATTERN.source, 'i');
    const titleFirstModel = titleModelMatcher.exec(titleFirstToken)?.[0];
    if (titleFirstModel) {
      fail(
        `标题以车型代码「${titleFirstModel}」开头，占用了品牌位；请改为「品牌 + 产品类型 + 属性 + 件数 + 型号」结构`,
      );
    }

    // 安全件（头盔）：车型适配属于误导性声明，命中即拦截
    if (SAFETY_CATEGORIES_FOR_FITMENT.some((item) => item === (category ?? '').trim())) {
      VEHICLE_MODEL_PATTERN.lastIndex = 0;
      const models = [...allText.matchAll(VEHICLE_MODEL_PATTERN)].map((hit) => hit[0]);
      if (models.length > 0) {
        fail(
          `头盔不得按车型适配，请删除车型代码（${[...new Set(models)].join('、')}）并改用头围 / 尺码信息`,
        );
      }
    }
  }

  /**
   * 关键词重复、罗列、覆盖不足只做提示，不阻断生成。
   * 平台对"堆砌"的判定偏主观，商品名类关键词自然出现两三次属正常，交给商家确认更合理。
   */
  private collectKeywordWarnings(target: CopyContent, keywords: string[]): string[] {
    const warnings: string[] = [];
    if (keywords.length === 0) return warnings;

    const fields = bodyFields(target);
    for (const keyword of keywords) {
      for (const field of fields) {
        const times = countWord(field.text, keyword);
        if (times > KEYWORD_MAX_PER_FIELD) {
          warnings.push(`${field.name}中「${keyword}」出现 ${times} 次，建议只保留 1 次`);
        }
      }
      const total = countWord(
        fields.map((field) => field.text).join(' '),
        keyword,
      );
      if (total > KEYWORD_MAX_TOTAL) {
        warnings.push(
          `「${keyword}」在正文合计出现 ${total} 次，建议压到 ${KEYWORD_MAX_TOTAL} 次以内`,
        );
      }
    }

    for (const field of fields) {
      const run = findKeywordRun(field.text, keywords);
      if (run) {
        warnings.push(`${field.name}出现关键词罗列「${run}」，建议拆开写成自然句子`);
      }
    }
    return warnings;
  }

  /** 后台搜索词与后台字段措辞不得出现在买家可见正文，命中即拦截 */
  private assertNoBackendLeak(target: CopyContent, scene: string) {
    const fail = (message: string): never => {
      throw new UnprocessableEntityException(`${scene}${message}，请重试`);
    };

    const fields = bodyFields(target);
    const backend = normalizeForMatch(target.backendTerms);
    const backendTokenCount = backend ? backend.split(' ').length : 0;
    if (backendTokenCount >= 3) {
      for (const field of fields) {
        if (normalizeForMatch(field.text).includes(backend)) {
          fail(`${field.name}出现了后台搜索词内容，后台搜索词仅用于后台检索`);
        }
      }
    }

    const bodyText = fields.map((field) => field.text).join(' ').toLowerCase();
    const fieldPhrases = BACKEND_FIELD_PHRASES.filter((phrase) =>
      containsWord(bodyText, phrase),
    );
    if (fieldPhrases.length > 0) {
      fail(`正文出现后台字段措辞（${fieldPhrases.join('、')}），后台信息不能写入买家可见内容`);
    }
  }

  private parseContent(
    content: string,
    targetLanguage: AiLanguage,
  ): { zh: CopyContent; target: CopyContent; revisionNote: string } {
    const cleaned = content
      .replace(/```json/gi, '')
      .replace(/```/g, '')
      .trim();
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start < 0 || end <= start) {
      throw new BadGatewayException('AI 返回内容不是合法 JSON，请重试');
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(cleaned.slice(start, end + 1));
    } catch {
      throw new BadGatewayException('AI 返回内容不是合法 JSON，请重试');
    }

    const record = this.asRecord(parsed);
    if (!record) {
      throw new BadGatewayException('AI 返回结构不符合约定，请重试');
    }

    // 兼容模型把交付稿写成 en / de / ja / fr 等键名的情况
    const targetValue = record.target ?? record[targetLanguage] ?? record.en;

    return {
      zh: this.readContent(record.zh),
      target: this.readContent(targetValue),
      revisionNote: this.readString(record.revisionNote ?? record.revision_note),
    };
  }

  private asRecord(value: unknown): Record<string, unknown> | null {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  }

  private readString(value: unknown): string {
    return typeof value === 'string' ? value.trim() : '';
  }

  private readContent(value: unknown): CopyContent {
    const record = this.asRecord(value);
    if (!record) {
      throw new BadGatewayException('AI 返回缺少 zh / target 文案结构，请重试');
    }
    return {
      title: this.readString(record.title),
      highlight: this.readString(record.highlight),
      bullets: Array.isArray(record.bullets)
        ? record.bullets.map((item) => this.readString(item)).filter(Boolean)
        : [],
      description: this.readString(record.description),
      backendTerms: this.readString(record.backendTerms ?? record.backend_terms),
    };
  }

  private cropByType(
    content: { zh: CopyContent; target: CopyContent },
    copyType: AiCopyType,
  ): { zh: CopyContent; target: CopyContent } {
    const crop = (item: CopyContent): CopyContent => {
      switch (copyType) {
        case '标题':
          return {
            title: item.title,
            highlight: item.highlight,
            bullets: [],
            description: '',
            backendTerms: '',
          };
        case '五点卖点':
          return {
            title: '',
            highlight: item.highlight,
            bullets: item.bullets,
            description: '',
            backendTerms: '',
          };
        case '详情':
          return {
            title: '',
            highlight: '',
            bullets: [],
            description: item.description,
            backendTerms: '',
          };
        default:
          return item;
      }
    };
    return { zh: crop(content.zh), target: crop(content.target) };
  }

  private validateCopy(
    content: { zh: CopyContent; target: CopyContent },
    dto: GenerateCopyDto,
    keywords: string[],
  ): string[] {
    const rule = PLATFORM_RULES[dto.platform];
    const target = content.target;

    if (dto.copyType !== '五点卖点' && dto.copyType !== '详情' && !target.title) {
      throw new BadGatewayException('AI 未生成标题，请重试');
    }
    if (dto.copyType !== '标题' && dto.copyType !== '详情' && target.bullets.length === 0) {
      throw new BadGatewayException('AI 未生成卖点，请重试');
    }
    if (dto.copyType !== '标题' && dto.copyType !== '五点卖点' && !target.description) {
      throw new BadGatewayException('AI 未生成详情，请重试');
    }
    if (dto.copyType !== '标题' && dto.copyType !== '详情' && target.bullets.length !== rule.bulletMax) {
      throw new UnprocessableEntityException(
        `AI 生成卖点 ${target.bullets.length} 条，平台要求恰好 ${rule.bulletMax} 条，请重试`,
      );
    }

    const fullText = [target.title, target.highlight, ...target.bullets, target.description]
      .join(' ')
      .toLowerCase();
    const hitWords = BANNED_WORDS.filter((word) => containsWord(fullText, word));
    if (hitWords.length > 0) {
      throw new UnprocessableEntityException(
        `生成结果命中风险词：${hitWords.join('、')}，请重试或调整参数`,
      );
    }

    this.assertCompliance(target, rule, '生成结果', dto.category);

    // 关键词相关只做提示：堆砌/罗列/覆盖不足都不再丢弃整份文案
    const warnings = this.collectKeywordWarnings(target, keywords);
    // 非英语语种存在变格/词形变化，原样匹配容易误判，仅对英语做覆盖提示
    if (keywords.length > 0 && dto.copyType !== '标题' && (dto.targetLanguage ?? 'en') === 'en') {
      const missing = keywords.filter((word) => !isKeywordCovered(fullText, word));
      if (missing.length > 0) {
        warnings.push(`关键词未自然融入：${missing.join('、')}（长尾词可拆开使用）`);
      }
    }
    return warnings;
  }
}
