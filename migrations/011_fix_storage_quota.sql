-- 011_fix_storage_quota.sql
-- 修复：历史数据中部分用户的 storage_quota 异常为 0 或 NULL，导致存储统计永远显示 0.00MB
-- 原因：迁移 005 添加 storage_quota 列时使用了 DEFAULT 10485760，但若历史用户在迁移前已存在
--       且迁移因某些原因（如 ac_rate 列不存在）跳过，可能导致 storage_quota 残留为 0
-- 本脚本将所有 storage_quota = 0 或 NULL 的用户重置为默认 10MB

UPDATE `users`
SET `storage_quota` = 10485760
WHERE `storage_quota` IS NULL OR `storage_quota` = 0;
