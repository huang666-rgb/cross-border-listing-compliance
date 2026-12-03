import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

/**
 * 商家账号（对应数据库中已存在的 `user` 表）
 * 注意：表名为单数 user，字段为 email / password / company，与旧 `users` 表不同。
 */
@Entity('user')
export class User {
  @PrimaryGeneratedColumn({ type: 'int' })
  id: number;

  @Column({ type: 'varchar', length: 100, unique: true })
  email: string;

  @Column({ type: 'varchar', length: 255 })
  password: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  company: string | null;

  @Column({
    name: 'created_at',
    type: 'datetime',
    default: () => 'CURRENT_TIMESTAMP',
  })
  createdAt: Date;
}
