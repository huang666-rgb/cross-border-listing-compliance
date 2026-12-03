import type { RowDataPacket } from 'mysql2/promise';
import type { ProductStatus } from './product.dto.js';

export interface ProductRow extends RowDataPacket {
  id: number;
  name: string;
  nameEn: string | null;
  category: string;
  brand: string;
  material: string | null;
  specs: string | null;
  scenarios: string | null;
  audience: string | null;
  status: ProductStatus;
  createdAt: Date;
  updatedAt: Date;
}
