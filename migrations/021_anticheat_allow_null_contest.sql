-- 修复：允许 contest_cheating_logs.contest_id 为 NULL
-- 原因：练习提交（非比赛提交）触发 AI 检测警报时 contest_id 为 null，
-- 但原表结构定义为 NOT NULL，导致 INSERT 失败，管理员面板看不到任何记录。
-- 改为允许 NULL 后，练习提交的 AI 警报也能正常入库并显示。
--
-- 语义：
--   contest_id IS NULL  → 练习提交的 AI 警报
--   contest_id IS NOT NULL → 比赛提交的各类作弊警报

USE codearena;

ALTER TABLE `contest_cheating_logs`
  MODIFY COLUMN `contest_id` INT NULL DEFAULT NULL COMMENT '比赛 ID（NULL 表示练习提交）';

-- 已有的索引 idx_contest (contest_id, status) 在 NULL 值较少时仍可用，
-- 但 MySQL 对 NULL 的索引行为不一致，补充一个 idx_status 便于全局查询
ALTER TABLE `contest_cheating_logs`
  ADD KEY `idx_status` (`status`),
  ADD KEY `idx_created_global` (`created_at`);
