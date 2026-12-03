-- 002：商品资料字段（供关键词推荐使用）
-- 执行方式（在 backend 目录，按提示输入 MySQL 密码）：
--   mysql -u root -p cross_copy < sql/002_product_attributes.sql
-- 仅需执行一次；重复执行会因字段已存在而报错

ALTER TABLE products
  ADD COLUMN name_en VARCHAR(200) NULL AFTER name,
  ADD COLUMN material VARCHAR(200) NULL AFTER brand,
  ADD COLUMN specs VARCHAR(300) NULL AFTER material,
  ADD COLUMN scenarios VARCHAR(300) NULL AFTER specs,
  ADD COLUMN audience VARCHAR(200) NULL AFTER scenarios;

-- 为演示商品补充资料，便于验证后续关键词推荐
UPDATE products SET
  name_en = 'Non-Slip Yoga Mat',
  material = 'TPE',
  specs = '183 x 61 x 1 cm, 1.2 kg',
  scenarios = 'yoga, pilates, home workout',
  audience = 'beginners, home exercisers'
WHERE id = 1;

UPDATE products SET
  name_en = 'Stainless Steel Thermos Cup',
  material = '304 stainless steel',
  specs = '500 ml, double-wall vacuum',
  scenarios = 'office, commute, travel',
  audience = 'office workers, students'
WHERE id = 2;

UPDATE products SET
  name_en = 'Active Noise Cancelling Bluetooth Headphones',
  material = 'ABS + protein leather',
  specs = 'over-ear, 30 h battery',
  scenarios = 'commute, office, travel',
  audience = 'commuters, music lovers'
WHERE id = 3;

UPDATE products SET
  name_en = 'Aroma Ultrasonic Humidifier 300 ml',
  material = 'ABS + PP',
  specs = '300 ml, USB powered',
  scenarios = 'bedroom, office desk',
  audience = 'dry-climate households'
WHERE id = 4;

UPDATE products SET
  name_en = '65W GaN Fast Charger',
  material = 'GaN + flame-retardant PC',
  specs = '65 W, 2C1A',
  scenarios = 'travel, office, multi-device charging',
  audience = 'laptop and phone users'
WHERE id = 5;

UPDATE products SET
  name_en = 'Foldable Portable Treadmill',
  material = 'steel frame + ABS',
  specs = 'folded 120 x 60 cm, 12 km/h',
  scenarios = 'small apartments, home cardio',
  audience = 'renters, home fitness users'
WHERE id = 6;
