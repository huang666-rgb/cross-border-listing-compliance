-- 用户表：一个管理员 + 两个卖家
CREATE TABLE IF NOT EXISTS users (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  username VARCHAR(50) NOT NULL,
  display_name VARCHAR(50) NOT NULL,
  role ENUM('admin','seller') NOT NULL DEFAULT 'seller',
  password_hash VARCHAR(255) NOT NULL,
  status ENUM('normal','disabled') NOT NULL DEFAULT 'normal',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_users_username (username)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 账号命名按微信号规则：字母开头，6-20 位字母/数字/下划线/减号
-- 密码规则：6-20 位字母+数字组合
-- 密码：三个账号统一为 CkCopy2026
-- password_hash 为 Node scrypt 生成的 scrypt:<salt>:<hash>
INSERT INTO users (username, display_name, role, password_hash, status) VALUES
  ('admin001', '平台管理员', 'admin', 'scrypt:14a7ebff06ea2a548486e4d82471b311:cbc16a2ffae238577ad17208cff5e30027c30fe56175b4cb67008fedd647c861', 'normal'),
  ('seller_zhang', '张明', 'seller', 'scrypt:14a7ebff06ea2a548486e4d82471b311:cbc16a2ffae238577ad17208cff5e30027c30fe56175b4cb67008fedd647c861', 'normal'),
  ('seller_li', '李娜', 'seller', 'scrypt:14a7ebff06ea2a548486e4d82471b311:cbc16a2ffae238577ad17208cff5e30027c30fe56175b4cb67008fedd647c861', 'normal')
ON DUPLICATE KEY UPDATE
  display_name = VALUES(display_name),
  role = VALUES(role),
  password_hash = VALUES(password_hash),
  status = VALUES(status);
