-- 跨境文案助手：初始化数据库与商品表
-- 执行方式（在 backend 目录，按提示输入 MySQL 密码）：
--   mysql -u root -p < sql/init.sql

CREATE DATABASE IF NOT EXISTS cross_copy
  DEFAULT CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE cross_copy;

CREATE TABLE IF NOT EXISTS products (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(120) NOT NULL,
  name_en VARCHAR(200) NULL,
  category VARCHAR(50) NOT NULL,
  brand VARCHAR(80) NOT NULL,
  material VARCHAR(200) NULL,
  specs VARCHAR(300) NULL,
  scenarios VARCHAR(300) NULL,
  audience VARCHAR(200) NULL,
  status ENUM('draft', 'online') NOT NULL DEFAULT 'draft',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_status (status)
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_unicode_ci;

-- 与前端商品列表一致的演示数据，固定 id 方便重复执行
INSERT IGNORE INTO products
  (id, name, name_en, category, brand, material, specs, scenarios, audience, status)
VALUES
  (1, '专业防滑瑜伽垫', 'Non-Slip Yoga Mat', '运动', 'KeepFit',
   'TPE', '183 x 61 x 1 cm, 1.2 kg', 'yoga, pilates, home workout',
   'beginners, home exercisers', 'online'),
  (2, '304 不锈钢保温杯', 'Stainless Steel Thermos Cup', '家居', 'ThermoGo',
   '304 stainless steel', '500 ml, double-wall vacuum', 'office, commute, travel',
   'office workers, students', 'online'),
  (3, '主动降噪蓝牙耳机', 'Active Noise Cancelling Bluetooth Headphones', '3C', 'SoundX',
   'ABS + protein leather', 'over-ear, 30 h battery', 'commute, office, travel',
   'commuters, music lovers', 'draft'),
  (4, '香薰加湿器 300ml', 'Aroma Ultrasonic Humidifier 300 ml', '家居', 'MistCare',
   'ABS + PP', '300 ml, USB powered', 'bedroom, office desk',
   'dry-climate households', 'draft'),
  (5, '65W 氮化镓快充头', '65W GaN Fast Charger', '3C', 'VoltEdge',
   'GaN + flame-retardant PC', '65 W, 2C1A', 'travel, office, multi-device charging',
   'laptop and phone users', 'online'),
  (6, '折叠便携跑步机', 'Foldable Portable Treadmill', '运动', 'FitRun',
   'steel frame + ABS', 'folded 120 x 60 cm, 12 km/h', 'small apartments, home cardio',
   'renters, home fitness users', 'draft');
