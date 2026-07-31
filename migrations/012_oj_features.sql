-- ============ 012: OJ 常用功能 ============
-- 涵盖：题目讨论区 / 难度评分 / 题解区 / 用户关注 / 动态 /
--       每日打卡 / 比赛多模式排名 / 封榜 / 虚拟参与 / 成就扩展

-- ============ 1. 题目讨论区 ============
-- 每个题目下独立的讨论区，支持回复、点赞、spoiler 标记
DROP TABLE IF EXISTS `discussions`;
CREATE TABLE `discussions` (
  `id` VARCHAR(40) NOT NULL,
  `problem_id` INT NOT NULL,
  `parent_id` VARCHAR(40) DEFAULT NULL COMMENT '父评论 ID（NULL 表示顶级评论）',
  `user_id` VARCHAR(32) NOT NULL,
  `content` MEDIUMTEXT NOT NULL COMMENT 'Markdown 内容',
  `is_spoiler` TINYINT(1) NOT NULL DEFAULT 0 COMMENT '是否标记为题解 spoiler',
  `is_hidden` TINYINT(1) NOT NULL DEFAULT 0 COMMENT '管理员隐藏',
  `like_count` INT NOT NULL DEFAULT 0,
  `reply_count` INT NOT NULL DEFAULT 0,
  `created_at` BIGINT NOT NULL,
  `updated_at` BIGINT NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_problem` (`problem_id`),
  KEY `idx_parent` (`parent_id`),
  KEY `idx_user` (`user_id`),
  KEY `idx_created_at` (`created_at` DESC),
  CONSTRAINT `fk_disc_problem` FOREIGN KEY (`problem_id`) REFERENCES `problems` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_disc_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 讨论点赞表（用户-评论 多对多）
DROP TABLE IF EXISTS `discussion_likes`;
CREATE TABLE `discussion_likes` (
  `discussion_id` VARCHAR(40) NOT NULL,
  `user_id` VARCHAR(32) NOT NULL,
  `created_at` BIGINT NOT NULL,
  PRIMARY KEY (`discussion_id`, `user_id`),
  KEY `idx_user` (`user_id`),
  CONSTRAINT `fk_dl_discussion` FOREIGN KEY (`discussion_id`) REFERENCES `discussions` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_dl_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============ 2. 题目难度评分（用户打分 1-5 星） ============
DROP TABLE IF EXISTS `problem_ratings`;
CREATE TABLE `problem_ratings` (
  `problem_id` INT NOT NULL,
  `user_id` VARCHAR(32) NOT NULL,
  `rating` TINYINT NOT NULL COMMENT '1-5 星',
  `created_at` BIGINT NOT NULL,
  PRIMARY KEY (`problem_id`, `user_id`),
  KEY `idx_user` (`user_id`),
  CONSTRAINT `fk_pr_problem` FOREIGN KEY (`problem_id`) REFERENCES `problems` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_pr_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 题目表添加聚合字段：avg_rating（平均评分 0-5）与 rating_count（评分人数）
ALTER TABLE `problems`
  ADD COLUMN `avg_rating` DECIMAL(3,2) NOT NULL DEFAULT 0 AFTER `acceptance`,
  ADD COLUMN `rating_count` INT NOT NULL DEFAULT 0 AFTER `avg_rating`;

-- ============ 3. 题解区 ============
-- 用户撰写的题解（含官方题解标记），可被点赞 / 收藏
DROP TABLE IF EXISTS `solutions`;
CREATE TABLE `solutions` (
  `id` VARCHAR(40) NOT NULL,
  `problem_id` INT NOT NULL,
  `author_id` VARCHAR(32) NOT NULL,
  `title` VARCHAR(128) NOT NULL DEFAULT '',
  `content` MEDIUMTEXT NOT NULL COMMENT 'Markdown 内容',
  `language` VARCHAR(16) DEFAULT NULL COMMENT '代码语言（NULL 表示纯文字题解）',
  `is_official` TINYINT(1) NOT NULL DEFAULT 0 COMMENT '官方题解',
  `is_hidden` TINYINT(1) NOT NULL DEFAULT 0 COMMENT '管理员隐藏',
  `like_count` INT NOT NULL DEFAULT 0,
  `view_count` INT NOT NULL DEFAULT 0,
  `created_at` BIGINT NOT NULL,
  `updated_at` BIGINT NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_problem` (`problem_id`),
  KEY `idx_author` (`author_id`),
  KEY `idx_created_at` (`created_at` DESC),
  CONSTRAINT `fk_sol_problem` FOREIGN KEY (`problem_id`) REFERENCES `problems` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_sol_author` FOREIGN KEY (`author_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 题解点赞表
DROP TABLE IF EXISTS `solution_likes`;
CREATE TABLE `solution_likes` (
  `solution_id` VARCHAR(40) NOT NULL,
  `user_id` VARCHAR(32) NOT NULL,
  `created_at` BIGINT NOT NULL,
  PRIMARY KEY (`solution_id`, `user_id`),
  CONSTRAINT `fk_sl_solution` FOREIGN KEY (`solution_id`) REFERENCES `solutions` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_sl_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============ 4. 用户关注 / 动态 ============
DROP TABLE IF EXISTS `user_follows`;
CREATE TABLE `user_follows` (
  `follower_id` VARCHAR(32) NOT NULL COMMENT '关注者',
  `followee_id` VARCHAR(32) NOT NULL COMMENT '被关注者',
  `created_at` BIGINT NOT NULL,
  PRIMARY KEY (`follower_id`, `followee_id`),
  KEY `idx_followee` (`followee_id`),
  KEY `idx_follower` (`follower_id`),
  CONSTRAINT `fk_follower` FOREIGN KEY (`follower_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_followee` FOREIGN KEY (`followee_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 用户表添加关注/粉丝计数
ALTER TABLE `users`
  ADD COLUMN `following_count` INT NOT NULL DEFAULT 0 AFTER `ac_rate`,
  ADD COLUMN `follower_count` INT NOT NULL DEFAULT 0 AFTER `following_count`;

-- 动态表：聚合用户行为（AC 题目、解锁成就、写题解、报名比赛等）
DROP TABLE IF EXISTS `activities`;
CREATE TABLE `activities` (
  `id` VARCHAR(40) NOT NULL,
  `user_id` VARCHAR(32) NOT NULL,
  `type` VARCHAR(32) NOT NULL COMMENT 'AC_PROBLEM / SOLVE_DAILY / WRITE_SOLUTION / UNLOCK_ACHIEVEMENT / REGISTER_CONTEST / FOLLOW_USER',
  `target_id` VARCHAR(64) DEFAULT NULL COMMENT '关联对象 ID（题目ID / 题解ID / 成就ID 等）',
  `extra` JSON DEFAULT NULL COMMENT '附加数据',
  `created_at` BIGINT NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_user_created` (`user_id`, `created_at` DESC),
  KEY `idx_type` (`type`),
  CONSTRAINT `fk_act_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============ 5. 每日打卡 ============
-- 每日打卡题：管理员可指定每日推荐题目；用户完成打卡即记录
DROP TABLE IF EXISTS `daily_challenges`;
CREATE TABLE `daily_challenges` (
  `date` DATE NOT NULL COMMENT 'YYYY-MM-DD',
  `problem_id` INT NOT NULL,
  `created_at` BIGINT NOT NULL,
  PRIMARY KEY (`date`),
  KEY `idx_problem` (`problem_id`),
  CONSTRAINT `fk_dc_problem` FOREIGN KEY (`problem_id`) REFERENCES `problems` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 用户打卡记录表
DROP TABLE IF EXISTS `daily_checkins`;
CREATE TABLE `daily_checkins` (
  `user_id` VARCHAR(32) NOT NULL,
  `date` DATE NOT NULL,
  `problem_id` INT NOT NULL,
  `submission_id` VARCHAR(48) DEFAULT NULL,
  `created_at` BIGINT NOT NULL,
  PRIMARY KEY (`user_id`, `date`),
  KEY `idx_date` (`date`),
  KEY `idx_user` (`user_id`),
  CONSTRAINT `fk_ci_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_ci_problem` FOREIGN KEY (`problem_id`) REFERENCES `problems` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 用户表添加连续打卡天数 + 总打卡天数
ALTER TABLE `users`
  ADD COLUMN `streak_days` INT NOT NULL DEFAULT 0 AFTER `follower_count`,
  ADD COLUMN `total_checkins` INT NOT NULL DEFAULT 0 AFTER `streak_days`;

-- ============ 6. 比赛多模式排名 ============
-- 比赛表添加：评分模式 / 罚时（错误提交每题罚多少分钟） / 封榜 / 是否允许虚拟参与
ALTER TABLE `contests`
  ADD COLUMN `scoring_mode` ENUM('ICPC', 'OI', 'IOI', 'CF') NOT NULL DEFAULT 'ICPC' AFTER `type`,
  ADD COLUMN `penalty_per_wrong` INT NOT NULL DEFAULT 20 COMMENT 'ICPC 模式下每次错误提交的罚时（分钟）' AFTER `scoring_mode`,
  ADD COLUMN `is_frozen` TINYINT(1) NOT NULL DEFAULT 0 COMMENT '封榜（管理员手动封榜）' AFTER `penalty_per_wrong`,
  ADD COLUMN `frozen_at` BIGINT NULL DEFAULT NULL COMMENT '封榜时间戳',
  ADD COLUMN `freeze_minutes_before_end` INT NOT NULL DEFAULT 60 COMMENT '比赛结束前多少分钟自动封榜（0=不自动封榜）' AFTER `frozen_at`,
  ADD COLUMN `allow_virtual` TINYINT(1) NOT NULL DEFAULT 1 COMMENT '是否允许虚拟参与' AFTER `freeze_minutes_before_end`;

-- 比赛报名表添加虚拟参与标记
ALTER TABLE `contest_registrations`
  ADD COLUMN `is_virtual` TINYINT(1) NOT NULL DEFAULT 0 AFTER `registered_at`,
  ADD COLUMN `virtual_started_at` BIGINT NULL DEFAULT NULL COMMENT '虚拟参与开始时间（用作比赛开始时间）';

-- ============ 7. 成就扩展：定义系统预设成就（用 site_config 兜底即可） ============
-- 已有 achievements 表，本节仅插入预设定义（运行时由后端 services 自动检查并授予）
-- 不在 SQL 中插入数据，避免重复；后端用代码定义 ACHIEVEMENT_DEFS 常量

-- ============ 8. 提交表添加：判题打分（OI/IOI 模式按子任务得分） ============
ALTER TABLE `submissions`
  ADD COLUMN `score` INT NOT NULL DEFAULT 0 COMMENT 'OI/IOI 模式下的得分（0-100）' AFTER `total_cases`;
