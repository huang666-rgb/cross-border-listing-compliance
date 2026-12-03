import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

/**
 * 商品主数据（对应数据库中已存在的 `product` 表）
 * 多个卖点以英文分号 `;` 拼接存于 selling_point，适配车型同样以 `;` 拼接存于 fitment。
 */
@Entity('product')
export class Product {
  @PrimaryGeneratedColumn({ type: 'int' })
  id: number;

  /** 归属商家；数据库为 NOT NULL DEFAULT 1，无外键约束 */
  @Column({ name: 'user_id', type: 'int', default: 1 })
  userId: number;

  @Column({ type: 'varchar', length: 100 })
  name: string;

  @Column({ type: 'varchar', length: 30, nullable: true })
  category: string | null;

  @Column({ type: 'varchar', length: 50, nullable: true })
  brand: string | null;

  @Column({ type: 'varchar', length: 50, nullable: true })
  material: string | null;

  /** 卖点，形如 "免切割快拆;承重15kg;磨砂黑" */
  @Column({ name: 'selling_point', type: 'varchar', length: 500, nullable: true })
  sellingPoint: string | null;

  /** 适配车型，形如 "CB650R;CBR650R 2019-2023" */
  @Column({ type: 'varchar', length: 100, nullable: true })
  fitment: string | null;

  /** 认证，形如 "JASO AN-1" */
  @Column({ type: 'varchar', length: 50, nullable: true })
  cert: string | null;

  @Column({
    name: 'created_at',
    type: 'datetime',
    default: () => 'CURRENT_TIMESTAMP',
  })
  createdAt: Date;
}
