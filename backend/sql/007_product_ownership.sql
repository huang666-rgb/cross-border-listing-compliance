-- 商品归属：每条商品绑定到创建它的账号，不同账号之间数据隔离
ALTER TABLE products ADD COLUMN user_id INT UNSIGNED NULL AFTER id;
ALTER TABLE products ADD KEY idx_products_user_id (user_id);

-- 历史商品归到卖家张明，管理员与李娜从空开始
UPDATE products
SET user_id = (SELECT id FROM users WHERE username = 'seller_zhang')
WHERE user_id IS NULL;
