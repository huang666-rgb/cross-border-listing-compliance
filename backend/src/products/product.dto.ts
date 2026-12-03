export type ProductStatus = 'draft' | 'online';

export class CreateProductDto {
  userId?: number;
  name!: string;
  category!: string;
  brand!: string;
  status?: ProductStatus;
  nameEn?: string;
  material?: string;
  specs?: string;
  scenarios?: string;
  audience?: string;
}

export class UpdateProductDto {
  name?: string;
  category?: string;
  brand?: string;
  status?: ProductStatus;
  nameEn?: string;
  material?: string;
  specs?: string;
  scenarios?: string;
  audience?: string;
}
