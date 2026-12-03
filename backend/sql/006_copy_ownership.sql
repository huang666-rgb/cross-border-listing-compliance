-- 文案归属：每条文案绑定到创建它的账号，不同账号之间数据隔离
ALTER TABLE copies ADD COLUMN user_id INT UNSIGNED NULL AFTER id;
ALTER TABLE copies ADD KEY idx_copies_user_id (user_id);

-- 历史文案归到卖家张明，管理员与李娜从空开始
UPDATE copies
SET user_id = (SELECT id FROM users WHERE username = 'seller_zhang')
WHERE user_id IS NULL;
