import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { AuthService } from '../../auth/auth.service.js';
import { BatchImportDto, CreateProductDto, UpdateProductDto } from './product.dto.js';
import { buildTemplateBuffer } from './product-xlsx.js';
import { ProductsService } from './products.service.js';

/** 只依赖上传文件的实际字段，避免引入 @types/multer */
interface UploadedXlsxFile {
  originalname?: string;
  buffer?: Buffer;
}

function setXlsxHeaders(res: Response, filename: string): void {
  res.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  );
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="products.xlsx"; filename*=UTF-8''${encodeURIComponent(filename)}`,
  );
}

function parseOptionalPositiveInt(value: string | undefined, field: string): number | undefined {
  if (value === undefined || value === '') return undefined;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new BadRequestException(`${field} 必须是正整数`);
  }
  return parsed;
}

@Controller('api/products')
export class ProductsController {
  constructor(
    private readonly productsService: ProductsService,
    private readonly authService: AuthService,
  ) {}

  @Get()
  findAll(
    @Query('userId') userId?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.productsService.findAll(
      parseOptionalPositiveInt(userId, 'userId'),
      parseOptionalPositiveInt(page, 'page') ?? 1,
      parseOptionalPositiveInt(pageSize, 'pageSize') ?? 10,
    );
  }

  @Post('batch')
  batchImport(@Body() dto: BatchImportDto) {
    return this.productsService.batchImport(dto.userId, dto.items);
  }

  /** 下载导入模板：固定平铺列，不含 user_id */
  @Get('template')
  template(@Res() res: Response) {
    setXlsxHeaders(res, '商品导入模板.xlsx');
    res.send(buildTemplateBuffer());
  }

  /** 导入预校验：只解析不落库，逐行返回是否可导入 */
  @Post('import-preview')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(FileInterceptor('file'))
  preview(
    @Headers('authorization') authorization: string | undefined,
    @UploadedFile() file: UploadedXlsxFile | undefined,
  ) {
    const userId = this.authService.requireUserId(authorization);
    if (!file?.buffer || file.buffer.length === 0) {
      throw new BadRequestException('请选择要校验的 .xlsx 文件');
    }
    if (!file.originalname?.toLowerCase().endsWith('.xlsx')) {
      throw new BadRequestException('只支持 .xlsx 格式的文件');
    }
    return this.productsService.previewImport(userId, file.buffer);
  }

  /** 导入商品：归属由 token 身份决定，FormData 里的 userId 一律忽略 */
  @Post('import')
  @UseInterceptors(FileInterceptor('file'))
  import(
    @Headers('authorization') authorization: string | undefined,
    @UploadedFile() file: UploadedXlsxFile | undefined,
    // TODO: 等 JWT 接入后从 req.user 取 userId；前端 userId 仅过渡传参
    @Body('userId') _userId?: string,
  ) {
    const userId = this.authService.requireUserId(authorization);
    if (!file?.buffer || file.buffer.length === 0) {
      throw new BadRequestException('请选择要导入的 .xlsx 文件');
    }
    if (!file.originalname?.toLowerCase().endsWith('.xlsx')) {
      throw new BadRequestException('只支持 .xlsx 格式的文件');
    }
    return this.productsService.importFromBuffer(userId, file.buffer);
  }

  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.productsService.findOne(id);
  }

  @Post()
  create(@Body() dto: CreateProductDto) {
    return this.productsService.create(dto);
  }

  @Put(':id')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateProductDto) {
    return this.productsService.update(id, dto);
  }

  @Delete(':id')
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.productsService.remove(id);
  }
}
