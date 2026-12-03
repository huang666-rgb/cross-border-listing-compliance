-- 004：文案支持多目标语种（英语 / 德语 / 日语 / 法语）
-- 执行方式（在 backend 目录）：
--   mysql -u root -p cross_copy < sql/004_multilanguage.sql
-- 说明：language 列改为存储目标语种名称；内容列改为通用的 target/zh 结构。

ALTER TABLE copies
  ADD COLUMN title_target TEXT NULL AFTER keywords,
  ADD COLUMN bullets_target JSON NULL AFTER title_target,
  ADD COLUMN description_target MEDIUMTEXT NULL AFTER bullets_target;

UPDATE copies
SET title_target = title_en,
    bullets_target = bullets_en,
    description_target = description_en,
    language = CASE WHEN language IN ('中英', 'en', '英语') THEN '英语' ELSE language END;

ALTER TABLE copies
  MODIFY COLUMN title_target TEXT NOT NULL,
  MODIFY COLUMN bullets_target JSON NOT NULL,
  MODIFY COLUMN description_target MEDIUMTEXT NOT NULL,
  DROP COLUMN title_en,
  DROP COLUMN bullets_en,
  DROP COLUMN description_en,
  ALTER COLUMN language SET DEFAULT '英语',
  ADD KEY idx_language (language);
