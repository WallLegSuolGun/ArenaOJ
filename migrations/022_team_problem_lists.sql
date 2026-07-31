-- ============ 团队题单功能 ============
-- 团队所有者/管理员可以创建题单，将题目组织成集合供团队成员练习
--
-- team_problem_lists: 题单主表
-- team_problem_list_items: 题单-题目关联表（多对多）

USE codearena;

CREATE TABLE IF NOT EXISTS `team_problem_lists` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `team_id` INT NOT NULL COMMENT '所属团队 ID',
  `name` VARCHAR(128) NOT NULL COMMENT '题单名称',
  `description` TEXT NULL COMMENT '题单描述',
  `creator_id` VARCHAR(32) NOT NULL COMMENT '创建者用户 ID',
  `is_hidden` TINYINT NOT NULL DEFAULT 0 COMMENT '是否仅团队可见（1=仅团队，0=公开）',
  `sort_order` INT NOT NULL DEFAULT 0 COMMENT '排序权重',
  `created_at` BIGINT NOT NULL,
  `updated_at` BIGINT NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_team` (`team_id`),
  KEY `idx_creator` (`creator_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `team_problem_list_items` (
  `list_id` INT NOT NULL,
  `problem_id` INT NOT NULL,
  `sort_order` INT NOT NULL DEFAULT 0 COMMENT '在题单中的排序',
  `added_at` BIGINT NOT NULL,
  `added_by` VARCHAR(32) NOT NULL,
  PRIMARY KEY (`list_id`, `problem_id`),
  KEY `idx_problem` (`problem_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
