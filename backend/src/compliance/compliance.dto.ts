import { IsArray, IsIn, IsInt, IsOptional, IsString, ArrayMaxSize, Min } from 'class-validator';
import { AI_PLATFORMS, type AiPlatform } from '../ai/ai.dto.js';

/** 商品品类自检入参：只关心是否安全件，故用字符串由调用方传入 */
export class CheckCopyDto {
  @IsIn(AI_PLATFORMS)
  platform!: AiPlatform;

  /** 商品品类，如「头盔」「尾灯」；命中安全件清单时启用专项规则 */
  @IsOptional()
  @IsString()
  category?: string;

  /** 品牌名，用于校验标题是否「品牌在首位」 */
  @IsOptional()
  @IsString()
  brand?: string;

  /** 商品实际件数：1 表示单件，标题写「1 Set」即判规格不实 */
  @IsOptional()
  @IsInt()
  @Min(1)
  pieceCount?: number;

  @IsOptional()
  @IsString()
  title?: string;

  @IsOptional()
  @IsString()
  highlight?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @ArrayMaxSize(20)
  bullets?: string[];

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  backendTerms?: string;

  /** 已声明认证全集（法定全称），用于识别未声明认证宣称 */
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  certs?: string[];

  /** 参与堆砌检测的关键词，可不传 */
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  keywords?: string[];
}
