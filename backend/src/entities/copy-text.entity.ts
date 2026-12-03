import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

/**
 * 文案结果（对应数据库中已存在的 `copy_text` 表）
 * 五点描述在库中是独立列 bullet1~bullet6（Temu 允许 6 行），不是 JSON 数组。
 */
@Entity('copy_text')
export class CopyText {
  @PrimaryGeneratedColumn({ type: 'int' })
  id: number;

  @Column({ name: 'generation_id', type: 'int' })
  generationId: number;

  @Column({ type: 'varchar', length: 200, nullable: true })
  title: string | null;

  @Column({ type: 'varchar', length: 200, nullable: true })
  highlight: string | null;

  @Column({ type: 'varchar', length: 300, nullable: true })
  bullet1: string | null;

  @Column({ type: 'varchar', length: 300, nullable: true })
  bullet2: string | null;

  @Column({ type: 'varchar', length: 300, nullable: true })
  bullet3: string | null;

  @Column({ type: 'varchar', length: 300, nullable: true })
  bullet4: string | null;

  @Column({ type: 'varchar', length: 300, nullable: true })
  bullet5: string | null;

  @Column({ type: 'varchar', length: 400, nullable: true })
  bullet6: string | null;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ name: 'backend_terms', type: 'varchar', length: 300, nullable: true })
  backendTerms: string | null;

  /** 质检结果文本；库中没有独立的 compliance_result 表 */
  @Column({ name: 'check_result', type: 'varchar', length: 500, nullable: true })
  checkResult: string | null;

  @Column({
    name: 'created_at',
    type: 'datetime',
    default: () => 'CURRENT_TIMESTAMP',
  })
  createdAt: Date;
}
