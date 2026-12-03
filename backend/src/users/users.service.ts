import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import type { ResultSetHeader } from 'mysql2/promise';
import {
  ACCOUNT_PATTERN,
  ACCOUNT_RULE_MESSAGE,
  PASSWORD_PATTERN,
  PASSWORD_RULE_MESSAGE,
  hashPassword,
} from '../auth/account.rules.js';
import { DatabaseService } from '../database/database.service.js';
import type { UserItem, UserRow } from '../auth/auth.types.js';

export interface CreateUserInput {
  username: string;
  displayName: string;
  role: 'admin' | 'seller';
  password: string;
}

@Injectable()
export class UsersService {
  constructor(private readonly database: DatabaseService) {}

  async findAll(): Promise<UserItem[]> {
    const [rows] = await this.database.query<UserRow[]>(
      `SELECT id, username, display_name AS displayName, role, status,
              created_at AS createdAt
       FROM users ORDER BY id`,
    );

    return rows.map((row) => ({
      id: row.id,
      username: row.username,
      displayName: row.displayName,
      role: row.role,
      status: row.status,
      createdAt: row.createdAt,
    }));
  }

  /** 管理员新增账号：按微信规则校验账号与密码，唯一性检查后写入哈希 */
  async create(input: CreateUserInput): Promise<UserItem> {
    const username = typeof input.username === 'string' ? input.username.trim() : '';
    const displayName =
      typeof input.displayName === 'string' ? input.displayName.trim() : '';
    const role = input.role;
    const password = typeof input.password === 'string' ? input.password : '';

    if (!ACCOUNT_PATTERN.test(username)) {
      throw new BadRequestException(ACCOUNT_RULE_MESSAGE);
    }
    if (!displayName) {
      throw new BadRequestException('姓名不能为空');
    }
    if (role !== 'admin' && role !== 'seller') {
      throw new BadRequestException('角色只能是 admin 或 seller');
    }
    if (!PASSWORD_PATTERN.test(password)) {
      throw new BadRequestException(PASSWORD_RULE_MESSAGE);
    }

    const [existing] = await this.database.query<UserRow[]>(
      `SELECT id FROM users WHERE username = ?`,
      [username],
    );
    if (existing.length > 0) {
      throw new ConflictException('账号已存在');
    }

    const passwordHash = hashPassword(password);
    const [result] = await this.database.query<ResultSetHeader>(
      `INSERT INTO users (username, display_name, role, password_hash, status)
       VALUES (?, ?, ?, ?, 'normal')`,
      [username, displayName, role, passwordHash],
    );

    const [rows] = await this.database.query<UserRow[]>(
      `SELECT id, username, display_name AS displayName, role, status,
              created_at AS createdAt
       FROM users WHERE id = ?`,
      [result.insertId],
    );
    const row = rows[0];
    return {
      id: row.id,
      username: row.username,
      displayName: row.displayName,
      role: row.role,
      status: row.status,
      createdAt: row.createdAt,
    };
  }
}
