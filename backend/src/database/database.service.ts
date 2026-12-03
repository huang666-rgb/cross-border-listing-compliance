import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  createPool,
  type FieldPacket,
  type Pool,
  type ResultSetHeader,
  type RowDataPacket,
} from 'mysql2/promise';

@Injectable()
export class DatabaseService implements OnModuleInit, OnModuleDestroy {
  private readonly pool: Pool;

  constructor(private readonly configService: ConfigService) {
    this.pool = createPool({
      host: this.configService.get<string>('DB_HOST', '127.0.0.1'),
      port: Number(this.configService.get<string>('DB_PORT', '3306')),
      user: this.configService.get<string>('DB_USER', 'root'),
      password: this.configService.get<string>('DB_PASSWORD', ''),
      database: this.configService.get<string>('DB_NAME', 'cross_copy'),
      waitForConnections: true,
      connectionLimit: 10,
      queueLimit: 0,
      charset: 'utf8mb4',
      // UPDATE 未改值时 affectedRows 仍返回匹配行数，避免误判 404
      flags: ['FOUND_ROWS'],
    });
  }

  /** 统一走 ? 占位符 + 参数数组，由驱动负责转义 */
  query<T extends RowDataPacket[] | ResultSetHeader>(
    sql: string,
    params: unknown[] = [],
  ): Promise<[T, FieldPacket[]]> {
    return this.pool.query<T>(sql, params);
  }

  /** 轻量探活，供启动校验和健康检查使用 */
  async ping(): Promise<void> {
    await this.pool.query('SELECT 1');
  }

  /** 启动即校验数据库，配置错误时直接拒绝启动 */
  async onModuleInit() {
    try {
      await this.ping();
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(`数据库连接校验失败：${reason}`);
    }
  }

  async onModuleDestroy() {
    await this.pool.end();
  }
}
