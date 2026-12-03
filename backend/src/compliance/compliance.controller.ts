import { Body, Controller, Post } from '@nestjs/common';
import { CheckCopyDto } from './compliance.dto.js';
import { ComplianceService } from './compliance.service.js';

/** 纯规则自检，不依赖 AI / 数据库，任何来源的文案都能查 */
@Controller('compliance')
export class ComplianceController {
  constructor(private readonly complianceService: ComplianceService) {}

  @Post('check')
  check(@Body() dto: CheckCopyDto) {
    return this.complianceService.check(dto);
  }
}
