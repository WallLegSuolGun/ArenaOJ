-- ============ 题解审核机制 ============
-- 用户发布的题解需要管理员审核后才对其他用户公开
-- 讨论保持直接公开，不走审核流程
--
-- review_status 三态：
--   pending   待审核（默认，新题解和存量题解都为此状态）
--   approved  已通过（管理员审核通过，对其他用户公开可见）
--   rejected  已拒绝（管理员拒绝，作者可见 + 拒绝原因，其他用户不可见）
--
-- review_reason：管理员审核拒绝/通过时的备注（仅 rejected 时给作者展示）
-- reviewed_at：审核时间戳
-- reviewed_by：审核管理员 ID

USE codearena;

ALTER TABLE `solutions`
  ADD COLUMN `review_status` ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending' AFTER `is_hidden`,
  ADD COLUMN `review_reason` VARCHAR(500) NULL DEFAULT NULL AFTER `review_status`,
  ADD COLUMN `reviewed_at` BIGINT NULL DEFAULT NULL AFTER `review_reason`,
  ADD COLUMN `reviewed_by` VARCHAR(32) NULL DEFAULT NULL AFTER `reviewed_at`,
  ADD KEY `idx_review_status` (`review_status`);

-- 存量数据：默认值 'pending' 已自动应用到所有现有题解
-- 注意：原本 is_hidden=0 的题解会从"公开可见"变为"待审核不可见"
-- 这是有意为之，符合"全部改为待审核"的需求
