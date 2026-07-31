-- ============ 隐藏题目功能 ============
-- 管理员可将题目设为隐藏，仅管理员和参加包含该题目的进行中比赛的普通用户可见和提交
ALTER TABLE `problems`
  ADD COLUMN `is_hidden` TINYINT(1) NOT NULL DEFAULT 0 AFTER `acceptance`;

-- ============ 题目收藏功能 ============
-- 用户可以收藏题目，便于后续查看
DROP TABLE IF EXISTS `user_favorites`;
CREATE TABLE `user_favorites` (
  `user_id` VARCHAR(32) NOT NULL,
  `problem_id` INT NOT NULL,
  `created_at` BIGINT NOT NULL,
  PRIMARY KEY (`user_id`, `problem_id`),
  KEY `idx_user` (`user_id`),
  KEY `idx_problem` (`problem_id`),
  CONSTRAINT `fk_fav_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_fav_problem` FOREIGN KEY (`problem_id`) REFERENCES `problems` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============ 提交可见性 ============
-- 用户提交代码时可选择公开/私有，公开提交可被他人查看代码
ALTER TABLE `submissions`
  ADD COLUMN `is_public` TINYINT(1) NOT NULL DEFAULT 0 AFTER `status`;
