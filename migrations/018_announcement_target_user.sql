-- 018: announcements 表增加 target_user_id 字段
-- 支持管理员给用户单独发送通知
-- target_user_id 为 NULL 表示全站通知，非 NULL 表示定向通知
ALTER TABLE announcements
  ADD COLUMN target_user_id VARCHAR(32) NULL DEFAULT NULL AFTER is_active,
  ADD INDEX idx_target_user (target_user_id);
