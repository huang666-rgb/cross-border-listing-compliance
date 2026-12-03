import { Module } from '@nestjs/common';
import { CopiesModule } from '../copies/copies.module.js';
import { AiController } from './ai.controller.js';
import { AiService } from './ai.service.js';

@Module({
  imports: [CopiesModule],
  controllers: [AiController],
  providers: [AiService],
})
export class AiModule {}
