-- 005_user_files.sql
-- 用户多文件存储 + 配额管理

-- 用户表新增配额字段（默认 10MB）
ALTER TABLE `users`
  ADD COLUMN `storage_quota` BIGINT NOT NULL DEFAULT 10485760 COMMENT '存储配额（字节），默认 10MB' AFTER `ac_rate`;

-- 用户文件表
DROP TABLE IF EXISTS `user_files`;
CREATE TABLE `user_files` (
  `id` VARCHAR(32) NOT NULL,
  `user_id` VARCHAR(32) NOT NULL,
  `name` VARCHAR(128) NOT NULL COMMENT '文件名（含扩展名）',
  `language` VARCHAR(32) NOT NULL DEFAULT 'C++' COMMENT '语言：C++/Python/Java/JavaScript',
  `content` MEDIUMTEXT NOT NULL COMMENT '代码内容',
  `size` INT NOT NULL DEFAULT 0 COMMENT '文件大小（字节）',
  `problem_id` INT DEFAULT NULL COMMENT '关联题目ID（NULL 表示 Playground 自由文件）',
  `created_at` BIGINT NOT NULL,
  `updated_at` BIGINT NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_user` (`user_id`),
  KEY `idx_user_problem` (`user_id`, `problem_id`),
  CONSTRAINT `fk_uf_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
