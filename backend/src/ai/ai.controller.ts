import {
  BadRequestException,
  Body,
  Controller,
  HttpException,
  Post,
} from '@nestjs/common';
import { AI_LANGUAGE_LABELS } from './ai.dto.js';
import {
  GenerateCopyDto,
  RecommendKeywordsDto,
  RewriteCopyDto,
  FixCopyDto,
} from './ai.dto.js';
import { AiService } from './ai.service.js';
import { CopiesService } from '../copies/copies.service.js';

@Controller('ai')
export class AiController {
  constructor(
    private readonly aiService: AiService,
    private readonly copiesService: CopiesService,
  ) {}

  @Post('generate')
  async generate(@Body() dto: GenerateCopyDto) {
    try {
      const result = await this.aiService.generate(dto);
      const saved = await this.copiesService.recordGenerated({
        userId: dto.userId,
        productId: dto.productId ?? null,
        productName: dto.productName.trim(),
        platform: dto.platform,
        language: AI_LANGUAGE_LABELS[dto.targetLanguage ?? 'en'],
        copyType: dto.copyType,
        keywords: dto.keywords,
        zh: result.zh,
        target: result.target,
      });
      return {
        ...result,
        meta: {
          ...result.meta,
          generationId: saved.generationId,
          copyId: saved.copyId,
        },
      };
    } catch (error) {
      // 拦截与失败都要留痕，但不能掩盖原本的错误
      await this.copiesService
        .recordFailed({
          userId: dto.userId,
          productName: dto.productName.trim(),
          platform: dto.platform,
          language: AI_LANGUAGE_LABELS[dto.targetLanguage ?? 'en'],
          copyType: dto.copyType,
          status: error instanceof HttpException && error.getStatus() === 422 ? 'blocked' : 'failed',
          reason: this.errorMessage(error),
        })
        .catch(() => undefined);
      throw error;
    }
  }

  @Post('keywords')
  recommendKeywords(@Body() dto: RecommendKeywordsDto) {
    return this.aiService.recommendKeywords(dto);
  }

  @Post('rewrite')
  rewrite(@Body() dto: RewriteCopyDto) {
    return this.aiService.rewrite(dto);
  }

  /** 合规修正：自动检测违规项后逐项修正，修正稿保存为新版本 */
  @Post('fix')
  async fix(@Body() dto: FixCopyDto) {
    try {
      const result = await this.aiService.fix(dto);
      // 没有违规项时不产生新版本，避免留下重复记录
      if (result.violations.length === 0) {
        return result;
      }

      const saved = await this.copiesService.recordGenerated({
        userId: dto.userId,
        productId: dto.productId ?? null,
        productName: dto.productName.trim(),
        platform: dto.platform,
        language: AI_LANGUAGE_LABELS[dto.targetLanguage],
        copyType: dto.copyType,
        keywords: dto.keywords,
        zh: result.zh,
        target: result.target,
      });

      return {
        ...result,
        meta: {
          ...result.meta,
          generationId: saved.generationId,
          copyId: saved.copyId,
        },
      };
    } catch (error) {
      await this.copiesService
        .recordFailed({
          userId: dto.userId,
          productName: dto.productName.trim(),
          platform: dto.platform,
          language: AI_LANGUAGE_LABELS[dto.targetLanguage],
          copyType: dto.copyType,
          status: error instanceof HttpException && error.getStatus() === 422 ? 'blocked' : 'failed',
          reason: this.errorMessage(error),
        })
        .catch(() => undefined);
      throw error;
    }
  }

  private errorMessage(error: unknown): string {
    if (error instanceof HttpException) {
      const response = error.getResponse();
      if (typeof response === 'string') return response.slice(0, 500);
      const message = (response as { message?: unknown }).message;
      if (Array.isArray(message)) return message.join('；').slice(0, 500);
      if (typeof message === 'string') return message.slice(0, 500);
    }
    if (error instanceof BadRequestException) {
      return error.message.slice(0, 500);
    }
    return (error instanceof Error ? error.message : '生成失败').slice(0, 500);
  }
}
