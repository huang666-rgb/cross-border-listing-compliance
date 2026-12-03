import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { Repository } from 'typeorm';
import { User } from '../entities/user.entity.js';
import {
  ACCOUNT_PATTERN,
  ACCOUNT_RULE_MESSAGE,
  PASSWORD_PATTERN,
  PASSWORD_RULE_MESSAGE,
  hashPassword,
  verifyPassword,
} from './account.rules.js';
import type { LoginDto, RegisterDto } from './auth.dto.js';
import type { LoginResult } from './auth.types.js';

/**
 * 登录认证：数据来自数据库中已存在的 `user` 表（email / password / company）。
 * 密码兼容 scrypt 哈希与历史明文；`user` 表暂无 role 字段，登录结果统一按 seller 返回。
 */
@Injectable()
export class AuthService {
  /** 最小会话：token → userId。仅存内存，服务重启后需要重新登录 */
  private readonly sessions = new Map<string, number>();

  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
  ) {}

  async login(dto: LoginDto): Promise<LoginResult> {
    // 前端登录表单沿用 username 字段，这里按 email 处理
    const email = typeof dto.username === 'string' ? dto.username.trim() : '';
    const password = typeof dto.password === 'string' ? dto.password : '';

    if (!email) {
      throw new BadRequestException('账号不能为空');
    }
    if (!password) {
      throw new BadRequestException('密码不能为空');
    }

    const user = await this.userRepository.findOne({ where: { email } });
    if (!user || !verifyPassword(password, user.password)) {
      throw new UnauthorizedException('账号或密码错误');
    }

    const token = randomUUID();
    this.sessions.set(token, user.id);

    return {
      id: user.id,
      username: user.email,
      displayName: user.company ?? user.email,
      role: 'seller',
      token,
    };
  }

  /** 自助注册：账号、密码规则与用户管理一致，账号已存在时拒绝 */
  async register(dto: RegisterDto): Promise<LoginResult> {
    const account = typeof dto.username === 'string' ? dto.username.trim() : '';
    const password = typeof dto.password === 'string' ? dto.password : '';

    if (!ACCOUNT_PATTERN.test(account)) {
      throw new BadRequestException(ACCOUNT_RULE_MESSAGE);
    }
    if (!PASSWORD_PATTERN.test(password)) {
      throw new BadRequestException(PASSWORD_RULE_MESSAGE);
    }

    const existing = await this.userRepository.findOne({ where: { email: account } });
    if (existing) {
      throw new ConflictException('账号已存在，请直接登录');
    }

    const user = await this.userRepository.save(
      this.userRepository.create({
        email: account,
        password: hashPassword(password),
        company: null,
      }),
    );

    const token = randomUUID();
    this.sessions.set(token, user.id);

    return {
      id: user.id,
      username: user.email,
      displayName: user.company ?? user.email,
      role: 'seller',
      token,
    };
  }

  /** 从 Authorization: Bearer <token> 中解析当前登录账号；未登录或 token 失效抛 401 */
  requireUserId(authorization: string | undefined): number {
    const token = authorization?.startsWith('Bearer ')
      ? authorization.slice('Bearer '.length).trim()
      : '';
    const userId = token === '' ? undefined : this.sessions.get(token);
    if (userId === undefined) {
      throw new UnauthorizedException('登录状态已失效，请重新登录');
    }
    return userId;
  }

  /** 管理员专属操作的身份校验：`user` 表暂无 role 列，暂时一律拒绝 */
  async requireAdmin(authorization: string | undefined): Promise<number> {
    this.requireUserId(authorization);
    throw new ForbiddenException('当前账号表尚未配置角色字段，管理员功能暂不可用');
  }
}
