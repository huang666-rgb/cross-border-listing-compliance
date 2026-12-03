/**
 * 商品入参：字段与 `product` 表列对应，卖点按数组传入，落库时用 `;` 拼接。
 */
export class BatchImportItemDto {
  name?: string;
  category?: string;
  brand?: string;
  material?: string;
  sellingPoints?: string[];
  fitment?: string;
  cert?: string;
}

export class BatchImportDto {
  /** 导入归属账号，沿用商品数据隔离 */
  userId?: number;
  items?: BatchImportItemDto[];
}

export class CreateProductDto {
  userId?: number;
  name?: string;
  category?: string;
  brand?: string;
  material?: string;
  sellingPoints?: string[];
  fitment?: string;
  cert?: string;
}

export class UpdateProductDto {
  name?: string;
  category?: string;
  brand?: string;
  material?: string;
  sellingPoints?: string[];
  fitment?: string;
  cert?: string;
}
