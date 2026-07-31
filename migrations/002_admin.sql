-- ============ Admin 角色迁移 ============
-- 1. 给 users 表添加 role 字段
ALTER TABLE `users`
  ADD COLUMN `role` ENUM('user', 'admin') NOT NULL DEFAULT 'user' AFTER `title`;

-- 2. 网站配置表
CREATE TABLE IF NOT EXISTS `site_config` (
  `key` VARCHAR(64) NOT NULL,
  `value` TEXT,
  `updated_at` BIGINT NOT NULL,
  `updated_by` VARCHAR(32),
  PRIMARY KEY (`key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. 默认配置
INSERT INTO `site_config` (`key`, `value`, `updated_at`, `updated_by`) VALUES
  ('site_name', 'CodeArena', UNIX_TIMESTAMP() * 1000, 'system'),
  ('site_tagline', '在终端与图形之间，重写刷题体验', UNIX_TIMESTAMP() * 1000, 'system'),
  ('default_time_limit', '1000', UNIX_TIMESTAMP() * 1000, 'system'),
  ('default_memory_limit', '256', UNIX_TIMESTAMP() * 1000, 'system'),
  ('enable_registration', 'true', UNIX_TIMESTAMP() * 1000, 'system'),
  ('maintenance_mode', 'false', UNIX_TIMESTAMP() * 1000, 'system')
ON DUPLICATE KEY UPDATE `key` = `key`;
