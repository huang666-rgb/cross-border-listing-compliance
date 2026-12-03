import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

/** 生成记录（对应数据库中已存在的 `generation` 表）：一次生成 = 一行 */
@Entity('generation')
export class Generation {
  @PrimaryGeneratedColumn({ type: 'int' })
  id: number;

  @Column({ name: 'product_id', type: 'int' })
  productId: number;

  @Column({ type: 'varchar', length: 20, nullable: true })
  platform: string | null;

  @Column({ type: 'varchar', length: 10, nullable: true })
  language: string | null;

  /** 数据库默认值为 'done' */
  @Column({ type: 'varchar', length: 10, default: 'done' })
  status: string;

  @Column({
    name: 'created_at',
    type: 'datetime',
    default: () => 'CURRENT_TIMESTAMP',
  })
  createdAt: Date;
}
