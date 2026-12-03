import { Body, Controller, Get, Headers, Post } from '@nestjs/common';
import { AuthService } from '../auth/auth.service.js';
import { UsersService } from './users.service.js';
import type { CreateUserInput } from './users.service.js';

@Controller('users')
export class UsersController {
  constructor(
    private readonly usersService: UsersService,
    private readonly authService: AuthService,
  ) {}

  @Get()
  findAll() {
    return this.usersService.findAll();
  }

  /** 管理员新增账号：仅 admin 可调用 */
  @Post()
  async create(
    @Headers('authorization') authorization: string | undefined,
    @Body() dto: CreateUserInput,
  ) {
    await this.authService.requireAdmin(authorization);
    return this.usersService.create(dto);
  }
}
