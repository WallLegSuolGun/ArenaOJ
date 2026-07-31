-- ============ 判题队列改造 ============
-- 添加 judged_at（判题完成时间）和 error_message（CE/RE 详情）字段
-- 添加复合索引方便 worker 轮询 Pending 提交

USE codearena;

-- 添加判题完成时间
ALTER TABLE `submissions`
  ADD COLUMN `judged_at` BIGINT NULL DEFAULT NULL AFTER `created_at`;

-- 添加错误信息字段（CE 编译错误、RE 运行时错误详情）
ALTER TABLE `submissions`
  ADD COLUMN `error_message` MEDIUMTEXT NULL DEFAULT NULL AFTER `status`;

-- 索引：worker 按时间顺序捞取 Pending 提交
CREATE INDEX `idx_status_created` ON `submissions` (`status`, `created_at`);
