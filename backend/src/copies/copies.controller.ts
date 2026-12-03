import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { CreateCopyDto, UpdateCopyDto, UpdateCopyStatusDto } from './copies.dto.js';
import { CopiesService } from './copies.service.js';

@Controller('copies')
export class CopiesController {
  constructor(private readonly copiesService: CopiesService) {}

  @Get()
  list(@Query('userId', ParseIntPipe) userId: number) {
    return this.copiesService.list(userId);
  }

  @Get(':id')
  get(@Param('id', ParseIntPipe) id: number) {
    return this.copiesService.getById(id);
  }

  @Post()
  create(@Body() dto: CreateCopyDto) {
    return this.copiesService.create(dto);
  }

  @Put(':id/status')
  updateStatus(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateCopyStatusDto,
  ) {
    return this.copiesService.updateStatus(id, dto.status);
  }

  @Put(':id')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateCopyDto) {
    return this.copiesService.update(id, dto);
  }

  @Delete(':id')
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.copiesService.remove(id);
  }
}
