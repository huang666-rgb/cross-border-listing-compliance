-- 商品表（新模型）：属性与卖点标签使用 JSON，状态使用中文
-- 执行方式（在 backend 目录）：
--   mysql -u root -p cross_copy < sql/008_product_table.sql

CREATE TABLE IF NOT EXISTS product (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NULL COMMENT '归属账号，沿用商品数据隔离',
  name_cn VARCHAR(255) NOT NULL COMMENT '中文商品名',
  category VARCHAR(100) DEFAULT '' COMMENT '运动/家居/3C',
  brand VARCHAR(100) DEFAULT '',
  attrs JSON NULL COMMENT '属性，如{"材质":"天然橡胶","尺寸":"183cm"}',
  tags JSON NULL COMMENT '卖点标签，如["防滑","环保"]',
  status VARCHAR(50) DEFAULT '草稿' COMMENT '草稿/已上线',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_product_user_id (user_id)
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_unicode_ci;

-- 将旧 products 表数据迁移到 product（保留原 id、归属与时间，便于旧引用继续可用）
INSERT INTO product
  (id, user_id, name_cn, category, brand, attrs, tags, status, created_at, updated_at)
SELECT
  p.id,
  p.user_id,
  p.name,
  COALESCE(p.category, ''),
  COALESCE(p.brand, ''),
  JSON_MERGE_PATCH(
    IF(p.material IS NULL OR p.material = '', JSON_OBJECT(), JSON_OBJECT('材质', p.material)),
    IF(p.specs IS NULL OR p.specs = '', JSON_OBJECT(), JSON_OBJECT('规格', p.specs)),
    IF(p.scenarios IS NULL OR p.scenarios = '', JSON_OBJECT(), JSON_OBJECT('场景', p.scenarios)),
    IF(p.audience IS NULL OR p.audience = '', JSON_OBJECT(), JSON_OBJECT('人群', p.audience))
  ),
  JSON_ARRAY(),
  CASE p.status WHEN 'online' THEN '已上线' ELSE '草稿' END,
  p.created_at,
  p.updated_at
FROM products p
WHERE NOT EXISTS (SELECT 1 FROM product q WHERE q.id = p.id)
ORDER BY p.id;
