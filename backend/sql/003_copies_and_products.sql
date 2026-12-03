-- 003：文案持久化表 + 补充 4 个商品（共 10 个）
-- 执行方式（在 backend 目录，按提示输入 MySQL 密码）：
--   mysql -u root -p cross_copy < sql/003_copies_and_products.sql

CREATE TABLE IF NOT EXISTS copies (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  product_id INT UNSIGNED NULL,
  product_name VARCHAR(200) NOT NULL,
  platform VARCHAR(20) NOT NULL,
  copy_type VARCHAR(20) NOT NULL,
  language VARCHAR(20) NOT NULL DEFAULT '中英',
  keywords VARCHAR(500) NULL,
  title_en TEXT NOT NULL,
  bullets_en JSON NOT NULL,
  description_en MEDIUMTEXT NOT NULL,
  title_zh TEXT NULL,
  bullets_zh JSON NULL,
  description_zh MEDIUMTEXT NULL,
  score TINYINT UNSIGNED NOT NULL DEFAULT 0,
  status ENUM('draft', 'adopted') NOT NULL DEFAULT 'draft',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_status (status),
  KEY idx_created_at (created_at),
  KEY idx_product_id (product_id)
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_unicode_ci;

INSERT IGNORE INTO products
  (id, name, name_en, category, brand, material, specs, scenarios, audience, status)
VALUES
  (7, '便携榨汁杯', 'Portable Blender Cup', '家居', 'FreshBlend',
   'ABS + AS', '350 ml, USB rechargeable', 'gym, office, travel',
   'fitness users, travelers', 'online'),
  (8, '15W 无线充电器', '15W Wireless Charger', '3C', 'ChargeMate',
   'ABS + aluminum alloy', '15 W, Qi compatible', 'office desk, bedside',
   'phone users, office workers', 'draft'),
  (9, '户外登山鞋', 'Outdoor Hiking Shoes', '运动', 'TrailPro',
   'mesh + synthetic leather', 'EU 39-45, 320 g', 'hiking, trail running',
   'hikers, outdoor beginners', 'draft'),
  (10, '折叠收纳箱', 'Foldable Storage Box', '家居', 'StorEase',
   'oxford fabric + PP board', '60 L, foldable', 'closet, car trunk, dorm',
   'renters, students', 'online');
