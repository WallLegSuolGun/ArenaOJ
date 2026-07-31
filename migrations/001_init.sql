-- ============ CodeArena 数据库 Schema ============
-- 使用 MySQL 8.0+

CREATE DATABASE IF NOT EXISTS codearena
  DEFAULT CHARACTER SET utf8mb4
  DEFAULT COLLATE utf8mb4_unicode_ci;

USE codearena;

-- ============ 用户表 ============
DROP TABLE IF EXISTS `users`;
CREATE TABLE `users` (
  `id` VARCHAR(32) NOT NULL,
  `username` VARCHAR(64) NOT NULL,
  `email` VARCHAR(128) DEFAULT NULL,
  `password_hash` VARCHAR(255) DEFAULT NULL,
  `avatar` VARCHAR(8) NOT NULL DEFAULT 'U',
  `bio` TEXT,
  `rating` INT NOT NULL DEFAULT 1200,
  `max_rating` INT NOT NULL DEFAULT 1200,
  `title` VARCHAR(64),
  `solved_count` INT NOT NULL DEFAULT 0,
  `submission_count` INT NOT NULL DEFAULT 0,
  `ac_rate` INT NOT NULL DEFAULT 0,
  `joined_at` BIGINT NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_username` (`username`),
  KEY `idx_rating` (`rating` DESC),
  KEY `idx_username` (`username`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============ 标签表 ============
DROP TABLE IF EXISTS `tags`;
CREATE TABLE `tags` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(32) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============ 题目表 ============
DROP TABLE IF EXISTS `problems`;
CREATE TABLE `problems` (
  `id` INT NOT NULL,
  `title` VARCHAR(128) NOT NULL,
  `title_en` VARCHAR(128) NOT NULL,
  `difficulty` ENUM('Easy', 'Medium', 'Hard') NOT NULL,
  `description` MEDIUMTEXT NOT NULL,
  `input_format` TEXT,
  `output_format` TEXT,
  `samples` JSON NOT NULL,
  `test_cases` JSON NOT NULL,
  `hint` TEXT,
  `time_limit` INT NOT NULL DEFAULT 1000,
  `memory_limit` INT NOT NULL DEFAULT 256,
  `total_submissions` INT NOT NULL DEFAULT 0,
  `ac_submissions` INT NOT NULL DEFAULT 0,
  `acceptance` DECIMAL(5,2) NOT NULL DEFAULT 0,
  `created_at` BIGINT NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_difficulty` (`difficulty`),
  KEY `idx_title` (`title`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============ 题目标签关联表 ============
DROP TABLE IF EXISTS `problem_tags`;
CREATE TABLE `problem_tags` (
  `problem_id` INT NOT NULL,
  `tag_id` INT NOT NULL,
  PRIMARY KEY (`problem_id`, `tag_id`),
  KEY `idx_tag` (`tag_id`),
  CONSTRAINT `fk_pt_problem` FOREIGN KEY (`problem_id`) REFERENCES `problems` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_pt_tag` FOREIGN KEY (`tag_id`) REFERENCES `tags` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============ 比赛表 ============
DROP TABLE IF EXISTS `contests`;
CREATE TABLE `contests` (
  `id` INT NOT NULL,
  `title` VARCHAR(128) NOT NULL,
  `description` TEXT,
  `start_time` BIGINT NOT NULL,
  `end_time` BIGINT NOT NULL,
  `status` ENUM('upcoming', 'ongoing', 'ended') NOT NULL,
  `type` ENUM('Rated', 'Unrated', 'Practice') NOT NULL DEFAULT 'Rated',
  `accent_color` VARCHAR(16) NOT NULL DEFAULT 'lime',
  `organizer` VARCHAR(64) NOT NULL,
  `participants` INT NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  KEY `idx_status` (`status`),
  KEY `idx_start_time` (`start_time`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============ 比赛-题目关联表 ============
DROP TABLE IF EXISTS `contest_problems`;
CREATE TABLE `contest_problems` (
  `contest_id` INT NOT NULL,
  `problem_id` INT NOT NULL,
  `display_index` INT NOT NULL DEFAULT 0,
  PRIMARY KEY (`contest_id`, `problem_id`),
  KEY `idx_contest` (`contest_id`),
  CONSTRAINT `fk_cp_contest` FOREIGN KEY (`contest_id`) REFERENCES `contests` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_cp_problem` FOREIGN KEY (`problem_id`) REFERENCES `problems` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============ 比赛报名表 ============
DROP TABLE IF EXISTS `contest_registrations`;
CREATE TABLE `contest_registrations` (
  `user_id` VARCHAR(32) NOT NULL,
  `contest_id` INT NOT NULL,
  `registered_at` BIGINT NOT NULL,
  PRIMARY KEY (`user_id`, `contest_id`),
  CONSTRAINT `fk_cr_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_cr_contest` FOREIGN KEY (`contest_id`) REFERENCES `contests` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============ 提交记录表 ============
DROP TABLE IF EXISTS `submissions`;
CREATE TABLE `submissions` (
  `id` VARCHAR(48) NOT NULL,
  `user_id` VARCHAR(32) NOT NULL,
  `problem_id` INT NOT NULL,
  `contest_id` INT DEFAULT NULL,
  `language` VARCHAR(16) NOT NULL,
  `code` MEDIUMTEXT NOT NULL,
  `status` VARCHAR(16) NOT NULL DEFAULT 'Pending',
  `time` INT NOT NULL DEFAULT 0,
  `memory` INT NOT NULL DEFAULT 0,
  `passed_cases` INT NOT NULL DEFAULT 0,
  `total_cases` INT NOT NULL DEFAULT 0,
  `created_at` BIGINT NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_user` (`user_id`),
  KEY `idx_problem` (`problem_id`),
  KEY `idx_contest` (`contest_id`),
  KEY `idx_created_at` (`created_at` DESC),
  CONSTRAINT `fk_sub_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_sub_problem` FOREIGN KEY (`problem_id`) REFERENCES `problems` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============ Rating 历史表 ============
DROP TABLE IF EXISTS `rating_history`;
CREATE TABLE `rating_history` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `user_id` VARCHAR(32) NOT NULL,
  `contest_id` INT NOT NULL,
  `contest_name` VARCHAR(128) NOT NULL,
  `rating` INT NOT NULL,
  `rank` INT NOT NULL,
  `date` BIGINT NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_user` (`user_id`),
  CONSTRAINT `fk_rh_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============ 成就表 ============
DROP TABLE IF EXISTS `achievements`;
CREATE TABLE `achievements` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `user_id` VARCHAR(32) NOT NULL,
  `achievement_id` VARCHAR(48) NOT NULL,
  `name` VARCHAR(64) NOT NULL,
  `description` VARCHAR(256),
  `icon` VARCHAR(32) NOT NULL,
  `color` VARCHAR(16) NOT NULL DEFAULT 'lime',
  `unlocked_at` BIGINT NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_user` (`user_id`),
  CONSTRAINT `fk_ach_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============ 提交热力图 ============
DROP TABLE IF EXISTS `submission_heatmap`;
CREATE TABLE `submission_heatmap` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `user_id` VARCHAR(32) NOT NULL,
  `date` DATE NOT NULL,
  `count` INT NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_user_date` (`user_id`, `date`),
  KEY `idx_user` (`user_id`),
  CONSTRAINT `fk_sh_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
